// "Hitung nego" di Clipboard Konversian: paket e-Katalog (INAPROC) dari item yang ada di Clipboard.
// Kalau nego per item N%, tampilkan harga BEFORE TAX yang harus diisi di e-Katalog untuk tiap item.
// Murni hitung di layar: TIDAK menyimpan apa pun ke database, qty dibaca dari Clipboard dan tidak ditulis balik.
// Mesin hitung + aturan pembulatan: shared/nego-hitung.js (dites di sana). File ini hanya UI dan kait ke S.
//
// Harga tayang = harga_ekat (after tax), SET dihitung sebagai 1 item dengan harga SET-nya. Selalu e-Katalog, juga saat
// "Mode harga output" Swasta aktif (diberi catatan di panel, tidak diam-diam memakai harga_swasta).
// Mode "Target pagu paket": ketik total pagu (basis after tax, sama dengan Sisa pagu di Clipboard); terisi otomatis dari
// S.checklistPagu kalau sesi punya pagu, tapi selalu bisa diketik sendiri. Panel mencari diskon seragam terkecil agar total <= pagu.
// Kolom "Harga RS (before tax)": arah terbalik. Isi harga yang ditawar RS (angka di riwayat negosiasi INAPROC) -> % nego dihitung.
// Pagu per section Kebutuhan RS belum dipakai: item Clipboard tidak punya section_id.
import {
  parseRupiah, parsePersen, hitungPaketNego, cariDiskonPagu, kolomBeforeTax,
} from '../../../shared/nego-hitung.js';

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const fmtRp = (n) => 'Rp ' + Number(n).toLocaleString('id-ID');
const fmtAngka = (n) => Number(n).toLocaleString('id-ID');
const fmtPct = (n) => Number(n).toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const TIP_MELESET = 'e-Katalog menghitung after tax dari before tax yang diisi, jadi hasilnya bisa selisih Rp 1-2 dari target. Aturan pembulatan e-Katalog belum diverifikasi.';

export function installNegoPaket(S) {
  const btn = document.getElementById('btn-hitung-nego');
  if (!btn) return;

  // ── state (hanya di layar; tidak dipersist) ──
  let overlay = null;
  let mode = 'seragam';          // 'seragam' | 'pagu'
  let diskonRaw = '';
  let paguRaw = '';
  let paguDiubah = false;        // true = user sudah mengetik pagu sendiri, jangan ditimpa S.checklistPagu
  const overrides = new Map();   // kunci baris (kode_produk) -> teks Nego % yang diketik user
  const tawar = new Map();       // kunci baris -> teks Harga RS (before tax) yang diketik user
  let terakhir = null;           // { h, siapSalin } hasil hitung terakhir (untuk tombol salin)

  const items = () => (S.clipboard || []).map((it) => ({
    tayang: Number(it.harga_ekat) > 0 ? Number(it.harga_ekat) : null,
    qty: it.qty,
  }));
  const kunci = (it, i) => it.kode_produk || ('#' + i);
  const paguSesi = () => (typeof S.checklistPagu !== 'undefined' && S.checklistPagu != null && Number(S.checklistPagu) > 0 ? Number(S.checklistPagu) : null);
  const toast = (msg, type, opts) => { if (S.showToast) S.showToast(msg, type, opts); };

  async function salin(teks, label) {
    try {
      await navigator.clipboard.writeText(teks);
      toast(label + ' disalin ✓');
    } catch {
      toast('Gagal menyalin ke clipboard', 'error');
    }
  }

  // ── DOM ──
  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'modal-overlay ng-overlay';
    overlay.id = 'nego-paket-modal';
    overlay.innerHTML = `<div class="modal-box ng-box" role="dialog" aria-modal="true" aria-labelledby="ng-title">
      <header class="ng-head">
        <div>
          <h3 class="ng-title" id="ng-title">Hitung nego paket</h3>
          <p class="ng-sub" id="ng-sub"></p>
        </div>
        <button type="button" class="ng-x" id="ng-close" aria-label="Tutup"><i class="ti ti-x"></i></button>
      </header>
      <div class="ng-ctrl">
        <div class="ng-seg" role="radiogroup" aria-label="Cara hitung">
          <label class="ng-seg-opt"><input type="radio" name="ng-mode" value="seragam" checked><span>Diskon seragam</span></label>
          <label class="ng-seg-opt" id="ng-opt-pagu"><input type="radio" name="ng-mode" value="pagu"><span>Target pagu paket</span></label>
        </div>
        <label class="ng-field" id="ng-f-diskon"><span>Diskon (%)</span><input type="text" id="ng-diskon" inputmode="decimal" autocomplete="off" placeholder="mis. 5 atau 5,5"></label>
        <label class="ng-field" id="ng-f-pagu" hidden><span>Pagu paket (after tax)</span><input type="text" id="ng-pagu" inputmode="numeric" autocomplete="off" placeholder="mis. 214.352.000"></label>
        <div class="ng-result" id="ng-result" aria-live="polite"></div>
      </div>
      <div class="ng-hint" id="ng-hint"></div>
      <div class="ng-scroll">
        <table class="ng-table">
          <thead><tr>
            <th>Produk</th><th class="n">Qty</th><th class="n">Tayang (after tax)</th><th class="n">Nego %</th><th class="n" title="Isi harga yang ditawar RS (before tax) untuk melihat besaran negonya">Harga RS (before tax)</th>
            <th class="n">After tax nego</th><th class="n">Isi di e-Katalog (before tax)</th>
          </tr></thead>
          <tbody id="ng-body"></tbody>
        </table>
        <div class="ng-empty" id="ng-empty" hidden>Clipboard kosong.</div>
      </div>
      <div class="ng-sum" id="ng-sum"></div>
      <div class="ng-notes" id="ng-notes"></div>
      <footer class="ng-foot">
        <button type="button" class="ng-btn primary" id="ng-copy-before" title="Satu angka per baris, urutan sama dengan Clipboard. Tempel ke Excel/Sheets."><i class="ti ti-copy"></i> Salin semua before tax</button>
      </footer>
    </div>`;
    (document.getElementById('app-root') || document.body).appendChild(overlay);

    overlay.addEventListener('click', (e) => { if (e.target === overlay) tutup(); });
    overlay.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation(); tutup();
    });
    overlay.querySelector('#ng-close').addEventListener('click', tutup);
    overlay.querySelectorAll('input[name="ng-mode"]').forEach((r) => r.addEventListener('change', () => {
      if (!r.checked) return;
      mode = r.value;
      segarkanKontrol();
      hitung();
    }));
    overlay.querySelector('#ng-diskon').addEventListener('input', (e) => { diskonRaw = e.target.value; hitung(); });
    const paguEl = overlay.querySelector('#ng-pagu');
    paguEl.addEventListener('input', (e) => { paguRaw = e.target.value; paguDiubah = true; hitung(); });
    paguEl.addEventListener('blur', () => {
      const n = parseRupiah(paguEl.value);
      if (Number.isFinite(n)) { paguRaw = fmtAngka(Math.round(n)); paguEl.value = paguRaw; }
    });
    overlay.querySelector('#ng-body').addEventListener('input', (e) => {
      const el = e.target.closest('input[data-ov], input[data-tw]');
      if (!el) return;
      const peta = el.dataset.tw != null ? tawar : overrides;
      const k = el.dataset.tw != null ? el.dataset.tw : el.dataset.ov;
      if (el.value.trim() === '') peta.delete(k); else peta.set(k, el.value);
      hitung();
    });
    overlay.querySelector('#ng-body').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-salin]');
      if (b && !b.disabled) salin(b.dataset.salin, 'Before tax ' + fmtAngka(b.dataset.salin));
    });
    overlay.querySelector('#ng-copy-before').addEventListener('click', () => {
      if (!terakhir || !terakhir.siapSalin) return;
      salin(kolomBeforeTax(terakhir.h.baris), 'Kolom before tax');
    });
    return overlay;
  }

  function buka() {
    if (!S.clipboard || !S.clipboard.length) { toast('Clipboard masih kosong', 'info'); return; }
    ensureOverlay();
    overlay.classList.add('open');
    sinkron();
    const f = overlay.querySelector(mode === 'pagu' ? '#ng-pagu' : '#ng-diskon');
    if (f) f.focus({ preventScroll: true });
  }
  function tutup() { if (overlay) overlay.classList.remove('open'); btn.focus({ preventScroll: true }); }
  const terbuka = () => !!(overlay && overlay.classList.contains('open'));

  // Segarkan isi saat panel dibuka atau isi Clipboard berubah: baris dibangun ulang, ketikan user dipertahankan.
  function sinkron() {
    if (!overlay) return;
    const clip = S.clipboard || [];
    const ada = new Set(clip.map(kunci));
    [...overrides.keys()].forEach((k) => { if (!ada.has(k)) overrides.delete(k); });
    [...tawar.keys()].forEach((k) => { if (!ada.has(k)) tawar.delete(k); });
    const pagu = paguSesi();
    if (!paguDiubah) paguRaw = pagu != null ? fmtAngka(pagu) : '';
    const body = overlay.querySelector('#ng-body');
    body.innerHTML = clip.map((it, i) => {
      const k = kunci(it, i);
      return `<tr data-i="${i}">
        <td class="ng-prod"><div class="ng-nama">${esc(it.nama_produk || '(tanpa nama)')}</div><div class="ng-kode">${esc(it.kode_produk || '')}${it.is_set ? ' · SET' : ''}</div></td>
        <td class="n ng-qty"></td>
        <td class="n ng-tayang"></td>
        <td class="n"><input type="text" class="ng-ov" data-ov="${esc(k)}" inputmode="decimal" autocomplete="off" aria-label="Nego % ${esc(it.nama_produk || it.kode_produk || 'baris ' + (i + 1))}" value="${esc(overrides.get(k) || '')}"></td>
        <td class="n"><input type="text" class="ng-ov ng-tw" style="width:112px" data-tw="${esc(k)}" inputmode="numeric" autocomplete="off" aria-label="Harga RS before tax ${esc(it.nama_produk || it.kode_produk || 'baris ' + (i + 1))}" value="${esc(tawar.get(k) || '')}"></td>
        <td class="n ng-after"></td>
        <td class="n ng-before"></td>
      </tr>`;
    }).join('');
    overlay.querySelector('#ng-empty').hidden = clip.length > 0;
    overlay.querySelector('#ng-diskon').value = diskonRaw;
    overlay.querySelector('#ng-pagu').value = paguRaw;
    segarkanKontrol();
    hitung();
  }

  function segarkanKontrol() {
    // Mode pagu selalu bisa dipilih: pagu terisi dari sesi kalau ada, kalau tidak ketik sendiri.
    overlay.querySelectorAll('input[name="ng-mode"]').forEach((r) => { r.checked = r.value === mode; });
    overlay.querySelector('#ng-f-diskon').hidden = mode === 'pagu';
    overlay.querySelector('#ng-f-pagu').hidden = mode !== 'pagu';
  }

  function hitung() {
    if (!overlay) return;
    const clip = S.clipboard || [];
    const its = items();
    const rowEls = overlay.querySelectorAll('#ng-body tr');

    // Isian per baris. Harga RS (before tax) menang atas Nego %; kosong = ikut diskon global; tidak valid = ditandai dan menahan salin.
    const ov = {}, hb = {};
    let rusak = 0;
    clip.forEach((it, i) => {
      const k = kunci(it, i);
      const tr = rowEls[i];
      const inPct = tr && tr.querySelector('input.ng-ov:not(.ng-tw)');
      const inTw = tr && tr.querySelector('input.ng-tw');
      const rawTw = tawar.get(k);
      let salahTw = false;
      if (rawTw != null && rawTw.trim() !== '') {
        const v = parseRupiah(rawTw);
        if (Number.isFinite(v)) hb[i] = v; else { salahTw = true; rusak++; }
      }
      const rawPct = overrides.get(k);
      let salahPct = false;
      if (rawPct != null && rawPct.trim() !== '') {
        const d = parsePersen(rawPct);
        if (Number.isFinite(d)) ov[i] = d; else { salahPct = true; if (!(i in hb)) rusak++; }
      }
      if (inTw) inTw.setAttribute('aria-invalid', String(salahTw));
      if (inPct) inPct.setAttribute('aria-invalid', String(salahPct && !(i in hb)));
    });
    const adaIsianBaris = Object.keys(ov).length + Object.keys(hb).length > 0;

    // Diskon global: dari ketikan (seragam) atau hasil pencarian pagu.
    let h = null, global = NaN, ket = '', ketKelas = '';
    if (mode === 'seragam') {
      global = parsePersen(diskonRaw);
      if (diskonRaw.trim() !== '' && !Number.isFinite(global)) { ket = 'Diskon harus angka, kurang dari 100.'; ketKelas = 'is-warn'; }
      else if (!Number.isFinite(global) && !adaIsianBaris) ket = 'Isi diskon, atau isi Harga RS di baris.';
      h = hitungPaketNego(its, { diskon: global, overrides: ov, hargaBefore: hb });
    } else {
      const pagu = parseRupiah(paguRaw);
      if (paguRaw.trim() !== '' && !Number.isFinite(pagu)) { ket = 'Pagu harus angka lebih dari 0.'; ketKelas = 'is-warn'; }
      else if (!Number.isFinite(pagu)) ket = 'Isi pagu untuk mencari diskon.';
      else {
        const r = cariDiskonPagu(its, pagu, { overrides: ov, hargaBefore: hb });
        if (!r) ket = 'Tidak ada item dengan harga e-Katalog.';
        else if (r.status === 'tidak-perlu') { global = 0; h = r.hasil; ket = 'Tidak perlu diskon'; ketKelas = 'is-ok'; }
        else if (r.status === 'diskon') { global = r.diskon; h = r.hasil; ket = `Diskon seragam minimal ${fmtPct(r.diskon)}%`; ketKelas = 'is-ok'; }
        else { ket = 'Pagu tidak tercapai, bahkan dengan diskon 99,99%. Cek baris yang diisi manual.'; ketKelas = 'is-warn'; }
      }
    }
    overlay.querySelector('#ng-result').textContent = ket;
    overlay.querySelector('#ng-result').className = 'ng-result ' + ketKelas;

    // Isi sel. Tanpa hasil: baris tetap menampilkan qty dan tayang saja.
    const dasar = h || hitungPaketNego(its, { diskon: NaN, overrides: {} });
    dasar.baris.forEach((b, i) => {
      const tr = rowEls[i]; if (!tr) return;
      const set = (sel, html) => { tr.querySelector(sel).innerHTML = html; };
      const inPct = tr.querySelector('input.ng-ov:not(.ng-tw)');
      const inTw = tr.querySelector('input.ng-tw');
      set('.ng-qty', fmtAngka(b.qty));
      tr.classList.toggle('is-tanpa', !b.adaHarga);
      inTw.disabled = !b.adaHarga;
      // Baris dari Harga RS: kolom Nego % menampilkan hasil hitungnya (terkunci). Selain itu isinya ketikan user.
      inPct.disabled = !b.adaHarga || b.dariHarga;
      if (b.dariHarga && b.diskon != null) inPct.value = fmtPct(Math.round(b.diskon * 100) / 100);
      else if (document.activeElement !== inPct) inPct.value = overrides.get(kunci(clip[i], i)) || '';
      inPct.placeholder = Number.isFinite(global) ? fmtPct(global) : '';
      if (!b.adaHarga) {
        set('.ng-tayang', '<span class="ng-badge">belum ada harga</span>');
        set('.ng-after', '—'); set('.ng-before', '—');
        return;
      }
      set('.ng-tayang', fmtAngka(b.tayang));
      if (b.before == null) { set('.ng-after', '—'); set('.ng-before', '—'); return; }
      set('.ng-after', fmtAngka(b.target) + (b.meleset ? `<div class="ng-meleset" title="${esc(TIP_MELESET)}">tercapai ${fmtAngka(b.tercapai)}</div>` : ''));
      set('.ng-before', `<span class="ng-before-val"><b>${fmtAngka(b.before)}</b><button type="button" class="ng-cp" data-salin="${b.before}" title="Salin ${b.before}" aria-label="Salin before tax ${b.before}"><i class="ti ti-copy"></i></button></span>`);
    });

    // Ringkasan
    const sum = overlay.querySelector('#ng-sum');
    const sel = h && h.selisih;
    const selTeks = !h || h.totalNego == null || !sel ? '—'
      : sel.diff === 0 ? 'Sama'
      : `${sel.diff < 0 ? 'turun' : 'naik'} ${fmtRp(Math.abs(sel.diff))} (${fmtPct(Math.abs(sel.pct))}%)`;
    const tayangTotal = dasar.totalTayang;
    sum.innerHTML = `
      <div><span>Total tayang</span><b>${tayangTotal != null ? fmtRp(tayangTotal) : '—'}</b></div>
      <div><span>Total setelah nego</span><b>${h && h.totalNego != null ? fmtRp(h.totalNego) : '—'}</b></div>
      <div><span>Selisih (nego paket)</span><b class="${sel && sel.diff < 0 ? 'is-turun' : sel && sel.diff > 0 ? 'is-naik' : ''}">${selTeks}</b></div>`;

    // Header + catatan
    overlay.querySelector('#ng-sub').textContent = `${clip.length} item · total qty ${fmtAngka(dasar.totalQty)} · hanya menghitung, tidak menyimpan`;
    const cat = [];
    if (S.modeSwastaOutput) cat.push('Mode harga output Swasta sedang aktif, tetapi kalkulator ini memakai harga e-Katalog.');
    if (dasar.nTanpaHarga > 0) cat.push(`${dasar.nTanpaHarga} item belum punya harga e-Katalog dan tidak ikut total.`);
    if (rusak > 0) cat.push(`${rusak} baris punya isian yang tidak valid. Kosongkan atau perbaiki dulu.`);
    if (h && h.nMeleset > 0) cat.push(`${h.nMeleset} baris after tax-nya meleset Rp 1-2 dari target karena pembulatan. Angka before tax tetap yang diisi. ${TIP_MELESET}`);
    if (h && h.totalNego != null) cat.push('Total setelah nego memakai after tax yang tercapai, bukan target.');
    overlay.querySelector('#ng-notes').innerHTML = cat.map((c) => `<p>${esc(c)}</p>`).join('');
    overlay.querySelector('#ng-hint').textContent = mode === 'pagu'
      ? 'Ketik total pagu paket (after tax, basis sama dengan Sisa pagu). Panel mencari diskon seragam terkecil agar total setelah nego tidak melebihi pagu. Baris yang diisi manual tetap dipakai.'
      : 'Isi Diskon untuk semua item. Atau isi Harga RS (before tax, seperti di riwayat negosiasi INAPROC) di baris untuk melihat besaran nego-nya. Nego % di baris mengganti diskon item itu saja.';

    const siapSalin = !!(h && rusak === 0 && h.baris.some((b) => b.before != null));
    overlay.querySelector('#ng-copy-before').disabled = !siapSalin;
    terakhir = { h: h || dasar, siapSalin };
  }

  btn.addEventListener('click', buka);

  // Dipanggil updateClipAggregates() (clipboard.js) tiap isi Clipboard / pagu berubah.
  S.updateNegoPaket = function updateNegoPaket() {
    const n = (S.clipboard || []).length;
    btn.disabled = n === 0;
    btn.title = n === 0 ? 'Tambahkan produk ke Clipboard dulu' : 'Hitung harga before tax e-Katalog untuk semua item di Clipboard kalau dinego';
    if (terbuka()) {
      if (n === 0) tutup(); else sinkron();
    }
  };
  S.updateNegoPaket();
}
