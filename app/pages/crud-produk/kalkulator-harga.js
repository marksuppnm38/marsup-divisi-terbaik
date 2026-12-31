// crud-produk/kalkulator-harga.js -- kalkulator nego cepat di tab Pricing detail set.
//
// Masukkan satu angka, pilih angka itu "Harga EKATALOG (after tax)" atau "Harga Upload (before tax)",
// lalu dua-duanya dikembalikan. Murni hitung di layar: TIDAK menyimpan apa pun ke database.
// Rumus sama dengan yang dipakai tabel di atasnya: UPLOAD = EKATALOG / 1.11 (FAKTOR_PPN dari Struktur Harga),
// dibulatkan ke rupiah (Math.round) seperti penyimpanan harga turunan.
//
// Mode "Pagu": nilai = pagu/anggaran maksimal (default before tax; bisa diganti after tax). Hasilnya sama dengan
// mode Upload/EKATALOG, tapi ditambah ringkasan "diskon minimal agar muat pagu" dari harga tayang saat ini.
//
// Bagian "Bandingkan" (opsional, lewat getAcuan / getKomponen dari index.js):
//   - Diskon (%) dari harga tayang saat ini, dua arah: ketik % -> angka terisi; ketik angka -> % terhitung.
//   - Total komponen set (SUM harga EKATALOG item x qty), dihitung saat diminta, lalu dibandingkan dengan
//     harga tayang nego. Dua-duanya after tax, jadi perbandingannya sebanding.

import { pesanError } from '../../../shared/pesan-error.js';
import { FAKTOR_PPN } from '../spek-maker/struktur-harga.js';
import { parseRupiah, parsePersen, modeAfterTax, hitungKalkulatorHarga, hitungDiskonPagu, hitungSelisih } from '../../../shared/nego-hitung.js';
import { showToast } from './ui-utils.js';

const LS_MODE = 'crud.kalkHarga.mode';
const LS_PAGU_TAX = 'crud.kalkHarga.paguTax';

// Mesin hitungnya dipindah ke shared/nego-hitung.js (dipakai juga oleh "Hitung nego" di Clipboard Konversian).
// Di-re-export di sini supaya API publik modul ini tidak berubah.
export { parseRupiah, parsePersen, modeAfterTax, hitungKalkulatorHarga, hitungDiskonPagu, hitungSelisih };

const fmtRp = (n) => 'Rp ' + Number(n).toLocaleString('id-ID');
const fmtPct = (n) => Number(n).toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
// "turun Rp 10.717.600 (5%)" / "naik ..." / "sama"
function selisihText(sel, kataTurun = 'turun', kataNaik = 'naik') {
  if (!sel) return '—';
  if (sel.diff === 0) return 'Sama';
  const arah = sel.diff < 0 ? kataTurun : kataNaik;
  return `${arah} ${fmtRp(Math.abs(sel.diff))} (${fmtPct(Math.abs(sel.pct))}%)`;
}

/**
 * Pasang kalkulator ke container (markup-nya ada di markup.js, #kalkHarga). Mengembalikan { refresh, resetKomponen }.
 *   onPakai(ekat)  : klik "Pakai ke kotak Harga EKATALOG".
 *   getAcuan()     : { ekat, tahun } harga tayang set saat ini, atau null.
 *   getKomponen()  : Promise<{ total, itemTanpaHarga } | { kosong: true } | { error }>, dipanggil hanya saat user minta.
 */
export function installKalkulatorHarga(root, { onPakai, getAcuan, getKomponen } = {}) {
  const noop = { refresh() {}, resetKomponen() {} };
  if (!root) return noop;
  const $ = (sel) => root.querySelector(sel);
  const input = $('#kalkInput');
  const outUpload = $('#kalkOutUpload');
  const outPpn = $('#kalkOutPpn');
  const outEkat = $('#kalkOutEkat');
  const pakaiBtn = $('#kalkPakai');
  const diskonEl = $('#kalkDiskon');
  const outAcuan = $('#kalkAcuan');
  const outSelisih = $('#kalkSelisih');
  const outKomponen = $('#kalkKomponen');
  const outVsKomponen = $('#kalkVsKomponen');
  const komponenBtn = $('#kalkKomponenBtn');
  const cmpNote = $('#kalkCmpNote');
  const copyBtns = root.querySelectorAll('[data-kalk-copy]');
  const modeEls = root.querySelectorAll('input[name="kalkMode"]');
  const paguTaxEl = $('#kalkPaguTax');       // <select> before/after, hanya tampil di mode Pagu
  const paguBox = $('#kalkPaguBox');         // ringkasan khusus pagu
  const outPaguDiskon = $('#kalkPaguDiskon');
  const outPaguHarga = $('#kalkPaguHarga');
  const outAcuanUpload = $('#kalkAcuanUpload');
  let hasil = null;
  let komponen = null; // { total, tanpaHarga } hasil terakhir; null = belum dihitung

  const rawMode = () => (root.querySelector('input[name="kalkMode"]:checked') || {}).value || 'ekat';
  // Mode efektif untuk hitung: 'pagu' + select "after" -> 'pagu_after'.
  const mode = () => {
    const m = rawMode();
    return m === 'pagu' && paguTaxEl && paguTaxEl.value === 'after' ? 'pagu_after' : m;
  };
  const acuan = () => {
    const a = getAcuan ? getAcuan() : null;
    return a && Number.isFinite(a.ekat) && a.ekat > 0 ? a : null;
  };

  try {
    const saved = localStorage.getItem(LS_MODE);
    if (saved === 'ekat' || saved === 'upload' || saved === 'pagu') modeEls.forEach((el) => { el.checked = el.value === saved; });
    const savedTax = localStorage.getItem(LS_PAGU_TAX);
    if (paguTaxEl && (savedTax === 'before' || savedTax === 'after')) paguTaxEl.value = savedTax;
  } catch { /* storage diblok: pakai default */ }

  function paintKomponen() {
    if (!komponen) {
      outKomponen.textContent = '—';
      outVsKomponen.textContent = '—';
      outVsKomponen.classList.remove('is-warn');
      if (komponenBtn) komponenBtn.textContent = 'Hitung';
      return;
    }
    outKomponen.textContent = fmtRp(Math.round(komponen.total));
    if (komponenBtn) komponenBtn.textContent = 'Hitung ulang';
    const sel = hasil ? hitungSelisih(hasil.ekat, komponen.total) : null;
    outVsKomponen.textContent = selisihText(sel, 'di bawah komponen', 'di atas komponen');
    // Harga set di bawah total komponen = berpotensi rugi dibanding menjual itemnya satu-satu.
    outVsKomponen.classList.toggle('is-warn', !!sel && sel.diff < 0);
  }

  function paintNote() {
    const bits = [];
    if (!acuan()) bits.push('Set ini belum punya harga EKATALOG, jadi diskon belum bisa dihitung.');
    if (komponen && komponen.tanpaHarga > 0) bits.push(`${komponen.tanpaHarga} item belum punya harga EKATALOG dan tidak ikut dalam total komponen.`);
    if (komponen) bits.push('Total komponen dihitung saat tombol diklik; klik Hitung ulang kalau komposisi berubah.');
    cmpNote.textContent = bits.join(' ');
  }

  function paint() {
    const raw = input.value.trim();
    const n = parseRupiah(raw);
    hasil = hitungKalkulatorHarga(n, mode());
    const invalid = raw !== '' && !hasil;
    input.setAttribute('aria-invalid', String(invalid));
    root.classList.toggle('is-invalid', invalid);
    outUpload.textContent = hasil ? fmtRp(hasil.upload) : '—';
    outPpn.textContent = hasil ? fmtRp(hasil.ppn) : '—';
    outEkat.textContent = hasil ? fmtRp(hasil.ekat) : '—';
    copyBtns.forEach((b) => { b.disabled = !hasil; });
    if (pakaiBtn) pakaiBtn.disabled = !hasil;
    // Nilai yang diketik user ditandai di baris hasilnya, supaya jelas mana input dan mana hasil hitung.
    root.querySelectorAll('.kalk-row[data-side]').forEach((row) => row.classList.toggle('is-input', !!hasil && row.dataset.side === (modeAfterTax(mode()) ? 'ekat' : 'upload')));
    if (paguTaxEl) paguTaxEl.hidden = rawMode() !== 'pagu';

    // Bandingkan dengan harga tayang saat ini
    const a = acuan();
    outAcuan.textContent = a ? `${fmtRp(a.ekat)}${a.tahun ? ` (${a.tahun})` : ''}` : '—';
    diskonEl.disabled = !a;
    const sel = a && hasil ? hitungSelisih(hasil.ekat, a.ekat) : null;
    outSelisih.textContent = selisihText(sel);
    // Isi kolom diskon dari angka, kecuali user sedang mengetik di kolom itu sendiri (jangan menimpa ketikannya).
    if (document.activeElement !== diskonEl) {
      diskonEl.value = sel ? fmtPct((Math.round(-sel.pct * 100) / 100) || 0) : ''; // `|| 0` supaya -0 tidak tampil "-0"
      diskonEl.removeAttribute('aria-invalid');
    }
    paintPagu(a, hasil);
    paintKomponen();
    paintNote();
  }

  // Ringkasan pagu: berapa diskon minimal dari harga tayang supaya muat pagu. Hanya tampil di mode Pagu.
  function paintPagu(a, h) {
    if (!paguBox) return;
    const aktif = rawMode() === 'pagu';
    paguBox.hidden = !aktif;
    if (!aktif) return;
    outAcuanUpload.textContent = a ? fmtRp(Math.round(a.ekat / FAKTOR_PPN)) : '—';
    const d = a && h ? hitungDiskonPagu(h.ekat, a.ekat) : null;
    if (d === null) { outPaguDiskon.textContent = '—'; outPaguHarga.textContent = '—'; return; }
    if (d === 0) { outPaguDiskon.textContent = 'Tidak perlu diskon (pagu ≥ harga tayang)'; outPaguHarga.textContent = '—'; return; }
    outPaguDiskon.textContent = fmtPct(d) + '%';
    // Harga tayang setelah diskon minimal itu, supaya kelihatan masih di bawah / pas pagu.
    outPaguHarga.textContent = fmtRp(Math.round(a.ekat * (1 - d / 100)));
  }

  input.addEventListener('input', paint);
  // Rapikan jadi "214.352.000" saat selesai mengetik (tidak saat mengetik, supaya kursor tidak loncat).
  input.addEventListener('blur', () => {
    const n = parseRupiah(input.value);
    if (Number.isFinite(n)) { input.value = Math.round(n).toLocaleString('id-ID'); paint(); }
  });
  modeEls.forEach((el) => el.addEventListener('change', () => {
    try { localStorage.setItem(LS_MODE, mode()); } catch { /* abaikan */ }
    paint();
  }));

  if (paguTaxEl) paguTaxEl.addEventListener('change', () => {
    try { localStorage.setItem(LS_PAGU_TAX, paguTaxEl.value); } catch { /* abaikan */ }
    paint();
  });

  // Ketik diskon % -> nilai terisi (diskon dihitung dari harga tayang saat ini); mode otomatis "EKATALOG" kecuali sedang di mode Pagu.
  diskonEl.addEventListener('input', () => {
    const a = acuan();
    const d = parsePersen(diskonEl.value);
    if (!a || !Number.isFinite(d)) { diskonEl.setAttribute('aria-invalid', String(diskonEl.value.trim() !== '')); return; }
    diskonEl.removeAttribute('aria-invalid');
    const harga = Math.round(a.ekat * (1 - d / 100));
    // Mode Pagu dipertahankan (nilai diisi sesuai basis pagu before/after tax); mode lain pindah ke EKATALOG.
    if (rawMode() !== 'pagu') modeEls.forEach((el) => { el.checked = el.value === 'ekat'; });
    const nilaiInput = modeAfterTax(mode()) ? harga : Math.round(harga / FAKTOR_PPN);
    input.value = nilaiInput.toLocaleString('id-ID');
    paint();
  });
  diskonEl.addEventListener('blur', () => { paint(); });

  copyBtns.forEach((btn) => btn.addEventListener('click', async () => {
    if (!hasil) return;
    const angka = String(hasil[btn.dataset.kalkCopy]); // angka polos tanpa titik: siap ditempel ke form / Excel
    try {
      await navigator.clipboard.writeText(angka);
      showToast('Disalin: ' + angka);
    } catch {
      showToast('Gagal menyalin, salin manual: ' + angka, true);
    }
  }));

  if (pakaiBtn) pakaiBtn.addEventListener('click', () => { if (hasil && onPakai) onPakai(hasil.ekat); });

  if (komponenBtn) komponenBtn.addEventListener('click', async () => {
    if (!getKomponen) return;
    const labelAsal = komponenBtn.textContent;
    komponenBtn.disabled = true;
    komponenBtn.textContent = 'Menghitung...';
    try {
      const r = await getKomponen();
      if (r && r.kosong) { showToast('Belum ada item di komposisi set ini', true); return; }
      if (!r || r.error) { showToast('Gagal ambil harga item: ' + pesanError(r && r.error), true); return; }
      komponen = { total: r.total, tanpaHarga: (r.itemTanpaHarga || []).length };
      paint();
    } finally {
      komponenBtn.disabled = false;
      if (komponenBtn.textContent === 'Menghitung...') komponenBtn.textContent = labelAsal;
    }
  });

  paint();
  return {
    /** Dipanggil index.js saat harga set (acuan) selesai dimuat / berubah. */
    refresh: paint,
    /** Dipanggil saat pindah set: total komponen milik set lain tidak berlaku lagi. */
    resetKomponen() { komponen = null; },
  };
}