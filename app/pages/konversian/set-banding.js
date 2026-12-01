// "Bandingkan SET dengan Clipboard" (tombol di kartu SET hasil Cari Produk).
// Kiri = permintaan RS yang sudah ada di Clipboard, kanan = isi SET existing. Per baris user memilih apa yang
// dipakai di SET baru; hasilnya "draft SET baru berbasis SET induk". SET induk tidak pernah berubah dan tidak ada
// yang disimpan ke database: draft hanya disalin (Excel/Sheets, atau Tempel Komposisi di Product Manager).
// Data perbandingan: RPC bandingkan_input_set yang sudah ada (sama dengan tab Cari SET). Logika murni: set-banding-logic.js.
import { bangunBaris, hitungDraft, ringkasDraft, toTsv, toHtml, draftToTsv } from './set-banding-logic.js';

export function installSetBanding(S) {
  const esc = s => S.escapeHtmlAttr(s == null ? '' : String(s));
  const cm = mm => (mm == null ? '' : (Number(mm) / 10).toLocaleString('id-ID', { maximumFractionDigits: 2 }));
  let ctx = null;      // { kodeSet, namaSet, rows }
  let filter = 'perlu'; // perlu | semua | sama
  let overlay = null;

  // Urutan tampil: yang butuh keputusan dulu. Urutan asli (sesuai Clipboard) tetap dipakai di dalam tiap kelompok.
  const PRIORITAS = { substitusi: 0, beda_ukuran: 0, hanya_input: 1, hanya_set: 2, tidak_dikenal: 3, persis: 4 };
  const PERLU = r => r.status !== 'persis';

  // Pilihan per status, dengan bahasa yang langsung menjelaskan akibatnya di SET baru.
  const PILIHAN = {
    substitusi:  [['tetap', 'Pertahankan item SET'], ['ganti', 'Gunakan item permintaan']],
    beda_ukuran: [['tetap', 'Pertahankan item SET'], ['ganti', 'Gunakan item permintaan']],
    hanya_input: [['abaikan', 'Abaikan'], ['tambah', 'Tambahkan ke SET']],
    hanya_set:   [['tetap', 'Pertahankan'], ['buang', 'Hapus dari SET']]
  };
  const KET = {
    persis: 'Sesuai',
    substitusi: 'Substitusi tersedia',
    beda_ukuran: 'Ukuran berbeda',
    hanya_input: 'Tidak terdapat di SET',
    hanya_set: 'Tidak diminta',
    tidak_dikenal: 'Kode tidak dikenal'
  };

  function clipMap() {
    const m = new Map();
    (S.clipboard || []).forEach(c => {
      // kode_produk (RB…), sama dengan kode di isi SET. kode_asli = kode vendor (AD…), bukan yang kita jual.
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
      <header class="sb-head">
        <div class="sb-head-txt">
          <h3 class="sb-title" id="sb-title">Bandingkan SET</h3>
          <p class="sb-sub" id="sb-sub"></p>
        </div>
        <button type="button" class="sb-x" id="sb-close" aria-label="Tutup"><i class="ti ti-x"></i></button>
      </header>
      <p class="sb-how">Kiri: permintaan RS. Kanan: isi SET yang ada. Tentukan item yang digunakan pada <b>SET baru</b>. SET asli tidak berubah dan tidak ada data yang disimpan.</p>
      <div class="sb-cover" id="sb-cover"></div>
      <div class="sb-bar">
        <div class="sb-tabs" id="sb-tabs" role="tablist" aria-label="Tampilkan"></div>
        <div class="sb-bulk" id="sb-bulk"></div>
      </div>
      <div class="sb-scroll" id="sb-body"></div>
      <footer class="sb-foot">
        <div class="sb-draft" id="sb-draft" aria-live="polite"></div>
        <div class="sb-btns">
          <button type="button" class="sb-btn" id="sb-copy-tabel" title="Tabel lengkap, siap ditempel ke Excel atau Google Sheets"><i class="ti ti-table-export"></i> Salin tabel perbandingan</button>
          <button type="button" class="sb-btn primary" id="sb-copy-draft" title="Kode dan qty komposisi SET baru. Tempel melalui Product Manager › Tempel Komposisi"><i class="ti ti-copy"></i> Salin komposisi SET baru</button>
        </div>
      </footer>
    </div>`;
    (document.getElementById('app-root') || document.body).appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) tutup(); });
    overlay.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); tutup(); } });
    overlay.querySelector('#sb-close').addEventListener('click', tutup);
    overlay.querySelector('#sb-copy-tabel').addEventListener('click', salinTabel);
    overlay.querySelector('#sb-copy-draft').addEventListener('click', salinDraft);
    overlay.querySelector('#sb-body').addEventListener('click', onBodyClick);
    overlay.querySelector('#sb-tabs').addEventListener('click', e => {
      const b = e.target.closest('[data-filter]'); if (!b) return;
      filter = b.dataset.filter; render();
    });
    overlay.querySelector('#sb-bulk').addEventListener('click', e => {
      const b = e.target.closest('[data-bulk]'); if (!b || !ctx) return;
      const [dari, ke] = b.dataset.bulk.split(':');
      ctx.rows.forEach(r => { if (r.status === dari || (dari === 'sub' && (r.status === 'substitusi' || r.status === 'beda_ukuran'))) r.aksi = ke; });
      render();
    });
    return overlay;
  }
  function tutup() { if (overlay) overlay.classList.remove('open'); }

  // HTML + TSV sekaligus: Excel/Sheets/Word memakai HTML (tabel bergaris), editor teks memakai TSV.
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
  const salinTabel = () => ctx && salin(toTsv(ctx.rows, ctx.namaSet), toHtml(ctx.rows, ctx.namaSet), 'Tabel perbandingan disalin. Siap ditempel ke Excel atau Google Sheets.');
  function salinDraft() {
    if (!ctx) return;
    const items = hitungDraft(ctx.rows);
    const html = `<table>${items.map(i => `<tr><td>${esc(i.kode)}</td><td>${i.qty}</td></tr>`).join('')}</table>`;
    salin(draftToTsv(items), html, `Komposisi SET baru (${items.length} item) disalin. Tempel melalui Product Manager › Tempel Komposisi.`);
  }

  function onBodyClick(e) {
    const b = e.target.closest('[data-aksi]');
    if (!b || !ctx) return;
    const r = ctx.rows[Number(b.dataset.i)];
    if (r) { r.aksi = b.dataset.aksi; render(); }
  }

  const qtyChip = q => (q == null ? '' : `<span class="sb-qty">×${q}</span>`);
  function sisi(kode, nama, qty, extra) {
    if (!kode && !nama) return '<span class="sb-none">—</span>';
    return `<div class="sb-name">${esc(nama || kode)}${qtyChip(qty)}</div><div class="sb-kode">${esc(kode)}</div>${extra || ''}`;
  }

  function render() {
    const rows = ctx.rows;
    const n = k => rows.filter(r => r.status === k).length;
    const diminta = rows.filter(r => r.status !== 'hanya_set').length;
    const sama = n('persis'), pengganti = n('substitusi') + n('beda_ukuran'), belum = n('hanya_input') + n('tidak_dikenal');
    const pct = diminta ? Math.round((sama / diminta) * 100) : 0;

    overlay.querySelector('#sb-cover').innerHTML = `
      <div class="sb-cover-txt"><b>${sama}</b> dari ${diminta} item permintaan sesuai dengan isi SET
        <span class="sb-cover-det">${pengganti ? ` · ${pengganti} dapat disubstitusi` : ''}${belum ? ` · ${belum} tidak terdapat di SET` : ''}</span></div>
      <div class="sb-meter" role="img" aria-label="${pct} persen item permintaan sesuai dengan isi SET"><span style="width:${pct}%"></span></div>`;

    const perlu = rows.filter(PERLU).length;
    if (filter === 'perlu' && !perlu) filter = 'semua';
    const tab = (k, label, c) => `<button type="button" role="tab" class="sb-tab${filter === k ? ' on' : ''}" data-filter="${k}" aria-selected="${filter === k}">${label} <span>${c}</span></button>`;
    overlay.querySelector('#sb-tabs').innerHTML = tab('perlu', 'Perlu ditinjau', perlu) + tab('semua', 'Semua', rows.length) + tab('sama', 'Sesuai', sama);

    const bulk = [];
    if (n('hanya_input')) bulk.push(`<button type="button" class="sb-link" data-bulk="hanya_input:tambah">Tambahkan semua item yang tidak terdapat di SET</button>`);
    if (pengganti) bulk.push(`<button type="button" class="sb-link" data-bulk="sub:ganti">Gunakan semua item permintaan</button>`);
    overlay.querySelector('#sb-bulk').innerHTML = bulk.join('');

    const tampil = rows.map((r, i) => ({ r, i }))
      .filter(({ r }) => filter === 'semua' || (filter === 'perlu' ? PERLU(r) : !PERLU(r)))
      .sort((a, b) => (PRIORITAS[a.r.status] - PRIORITAS[b.r.status]) || (a.i - b.i));

    const kolSet = `Isi ${esc(ctx.namaSet || ctx.kodeSet)}`;
    overlay.querySelector('#sb-body').innerHTML = tampil.length
      ? `<div class="sb-grid sb-gh" role="row"><div>Permintaan RS</div><div>${kolSet}</div><div>Pada SET baru</div></div>`
        + tampil.map(({ r, i }) => {
          const opsi = PILIHAN[r.status];
          const sel = (r.status === 'substitusi' || r.status === 'beda_ukuran') && r.selisihMm
            ? `<span class="sb-sel">selisih ${cm(r.selisihMm)} cm</span>` : '';
          const kurang = r.setQty != null && r.inQty != null && r.setQty < r.inQty
            ? `<div class="sb-warn">Qty di SET ${r.setQty}, diminta ${r.inQty}</div>` : '';
          const kiri = r.status === 'hanya_set' ? '<span class="sb-none">Tidak diminta</span>' : sisi(r.inKode, r.inNama, r.inQty);
          const kanan = (r.status === 'hanya_input' || r.status === 'tidak_dikenal') ? '<span class="sb-none">Tidak terdapat di SET</span>' : sisi(r.setKode, r.setNama, r.setQty, kurang);
          const ctl = opsi
            ? `<div class="sb-seg" role="group" aria-label="Pilihan untuk baris ini">${opsi.map(([a, label]) => `<button type="button" data-aksi="${a}" data-i="${i}" aria-pressed="${r.aksi === a}" class="${r.aksi === a ? 'on' : ''}">${label}</button>`).join('')}</div>`
            : (r.status === 'persis' ? '<span class="sb-ok"><i class="ti ti-check"></i> Digunakan</span>' : '<span class="sb-none">Tidak digunakan</span>');
          return `<div class="sb-grid sb-row st-${r.status} aksi-${r.aksi}">
            <div class="sb-c sb-l">${kiri}</div>
            <div class="sb-c sb-r">${kanan}</div>
            <div class="sb-c sb-d"><span class="sb-st">${KET[r.status] || r.status}${sel}</span>${ctl}</div>
          </div>`;
        }).join('')
      : '<div class="sb-empty">Tidak ada item pada tampilan ini.</div>';

    const d = ringkasDraft(rows), items = hitungDraft(rows);
    const bagian = [d.ganti && `${d.ganti} diganti`, d.tambah && `${d.tambah} ditambahkan`, d.buang && `${d.buang} dihapus`].filter(Boolean);
    overlay.querySelector('#sb-draft').innerHTML = `<b>SET baru: ${items.length} item</b><span>${bagian.length ? bagian.join(' · ') : 'identik dengan ' + esc(ctx.namaSet || 'SET asli')}</span>`;
  }

  S.bukaBandingSet = async function bukaBandingSet(kodeSet) {
    const kodeList = [...clipMap().keys()];
    if (!kodeList.length) { S.showToast('Clipboard masih kosong. Tambahkan item permintaan terlebih dahulu.', 'error'); return; }
    ensureOverlay();
    filter = 'perlu';
    overlay.classList.add('open');
    overlay.querySelector('#sb-title').textContent = kodeSet; // diganti nama SET begitu terbaca
    overlay.querySelector('#sb-sub').textContent = `Dibandingkan dengan ${kodeList.length} item permintaan di Clipboard`;
    ['#sb-cover', '#sb-tabs', '#sb-bulk', '#sb-draft'].forEach(q => { overlay.querySelector(q).innerHTML = ''; });
    overlay.querySelector('#sb-body').innerHTML = '<div class="sb-empty">Membandingkan…</div>';
    overlay.querySelector('#sb-close').focus();
    try {
      const r1 = await S.sesiFetch(`produk?kode_produk=eq.${encodeURIComponent(kodeSet)}&select=id,nama_produk&limit=1`);
      const p = (await r1.json())[0];
      if (!p) throw new Error('SET tidak ditemukan');
      const tolEl = document.getElementById('setcari-tol'), tcEl = document.getElementById('setcari-tc-chk');
      const { data, error } = await S.rpc('bandingkan_input_set', {
        p_set_id: Number(p.id), kode_list: kodeList,
        p_toleransi_mm: tolEl ? Number(tolEl.value) : 5.01, p_lintas_tc: !!(tcEl && tcEl.checked)
      });
      if (error) throw new Error(error.message || 'Gagal membandingkan');
      ctx = { kodeSet, namaSet: p.nama_produk || kodeSet, rows: bangunBaris(data || [], clipMap()) };
      overlay.querySelector('#sb-title').textContent = ctx.namaSet;
      render();
    } catch (err) {
      overlay.querySelector('#sb-body').innerHTML = `<div class="sb-empty">Perbandingan gagal: ${esc(err.message)}. Tutup jendela ini lalu coba kembali.</div>`;
    }
  };
}
