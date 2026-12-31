// Auto-Record + "Perlu tindakan".
//
// MASALAH: user lupa Record, atau lupa nutup sesi -> sesi nyangkut di Konversi Berjalan,
// konversi yang beneran kejadian (di-export / jadi SPH / di-klik e-Kat) gak punya Record.
//
// PRINSIP: status diturunkan dari KEJADIAN, bukan dari ingatan. Record dipecah jadi dua tahap
// berdasarkan SIAPA yang memutuskan:
//   Tahap 1 (simpan ke database): OTOMATIS, dipicu kejadian nyata — Export, Record SPH, atau
//     sesi mandek yang ditutup sweep. Cuma dibuat kalau sesi itu BELUM punya Record sama sekali
//     (jadi gak ada spam REV). Ditandai konversi_record.sumber = 'auto_export' | 'auto_sph' |
//     'auto_mandek' biar dashboard bisa bedain dari Record yang dikonfirmasi manusia.
//   Tahap 2 (Google Sheet): tetap KEPUTUSAN MANUSIA, tapi 1 ketukan ("Kirim ke Sheet").
// "Selesaikan Sesi" SENGAJA TIDAK auto-record: itu jalur resmi buat sesi cek-cek/diskusi yang gak
// jadi transaksi (lihat komentar btnEndSesi di clipboard.js).
//
// Semua isi Record bisa diturunkan dari data sesi yang sudah tersimpan: nama RS, sales, PIC
// (sesi_konversi), mode harga (mode_harga_swasta), kategori (dari tipe item) dan total
// (harga x qty, sama persis dengan computeKonversiSummary di index.js).
//
// Modul ini juga: kirim Record ke Sheet tanpa modal (sendRecordToSheet — payload & idempotency key
// record_id sama persis dengan alur Record manual), dan kotak "Perlu tindakan" di atas Konversi
// Berjalan (klik e-Kat tanpa Record, Record belum ke Sheet, sesi mandek, sesi kosong).
//
// Butuh: migration-auto-record.sql (kolom konversi_record.sumber). State lintas-file lewat S.

// ── Helper murni (di-export biar gampang dites) ─────────────────────────

// Sama persis dengan computeKonversiSummary() di index.js, tapi menerima daftar item.
export function summarizeItems(items, swasta) {
  const tipeSet = new Set((items || []).map(i => String(i.tipe || '').toUpperCase()));
  let kategori;
  if (tipeSet.size === 0) kategori = '-';
  else if (tipeSet.size > 1) kategori = 'Campuran';
  else {
    const t = [...tipeSet][0];
    kategori = t === 'INSTRUMENT' ? 'Instrumen' : t === 'SET' ? 'Set' : t === 'UNIT' ? 'Unit' : t;
  }
  let grandTotal = 0;
  (items || []).forEach(item => {
    const harga = swasta ? (item.harga_swasta || 0) : (item.harga_ekat || 0);
    grandTotal += harga * (item.qty || 1);
  });
  return { kategori, grandTotal };
}

export function idleDays(iso, now) {
  if (!iso) return 0;
  return Math.floor(((now || Date.now()) - new Date(iso).getTime()) / 86400000);
}

// Dari baris Record yang belum ke Sheet, sisakan cuma yang merupakan REVISI TERAKHIR sesinya
// (kalau revisi yang lebih baru sudah terkirim, yang lama gak relevan lagi). allRev = semua
// {sesi_id, revisi, synced_to_sheet} untuk sesi-sesi itu.
export function latestUnsynced(unsynced, allRev) {
  const maxRev = new Map();
  (allRev || []).forEach(r => { const k = String(r.sesi_id); maxRev.set(k, Math.max(maxRev.has(k) ? maxRev.get(k) : -1, Number(r.revisi) || 0)); });
  return (unsynced || []).filter(r => {
    if (r.sesi_id == null) return true; // record tanpa sesi: tampilkan apa adanya
    return (Number(r.revisi) || 0) >= (maxRev.get(String(r.sesi_id)) ?? -1);
  });
}

import { pesanError } from '../../../shared/pesan-error.js';
import { namaPicSaya } from './pic-login.js';
import { analisisBrand, teksPopupCampur } from './brand-sesi.js';

export const samePic = (pic, mine) => {
  const a = String(pic || '').trim().toLowerCase(), b = String(mine || '').trim().toLowerCase();
  return !!b && a === b;
};

const NOTE = { export: '[otomatis] dibuat saat Export', sph: '[otomatis] dibuat saat Record SPH', mandek: '[otomatis] sesi mandek ditutup', cepat: '' };

// ── Modul ───────────────────────────────────────────────────────────────
export function installAutoRecord(S) {
  const esc = (s) => S.escapeHtmlAttr(s);
  const idOk = (x) => /^[\w-]+$/.test(String(x));
  const inflight = new Map();

  async function api(path, opts) {
    const res = await S.sesiFetch(path, opts);
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.message || e.hint || ('HTTP ' + res.status));
    }
    if (res.status === 204) return null;
    return res.json().catch(() => null);
  }
  const enc = encodeURIComponent;

  // Umpan balik instan di tombol: Apps Script/Sheet bisa butuh beberapa detik, dan tanpa tanda apa pun orang
  // mengira klik-nya gak masuk (lalu klik lagi). Return fungsi restore(). Dipakai juga oleh handler di index.js.
  function btnBusy(btn, label) {
    if (!btn) return () => {};
    const icon = btn.querySelector('i'), span = btn.querySelector('span');
    const prev = { icon: icon ? icon.className : null, text: span ? span.textContent : null };
    btn.disabled = true;
    if (icon) icon.className = 'ti ti-loader-2 prj-spin';
    if (span) span.textContent = label;
    return () => {
      btn.disabled = false;
      if (icon && prev.icon != null) icon.className = prev.icon;
      if (span && prev.text != null) span.textContent = prev.text;
    };
  }

  async function latestRecord(sesiId) {
    const rows = await api(`konversi_record?sesi_id=eq.${enc(sesiId)}&select=*&order=revisi.desc&limit=1`);
    return rows && rows[0] ? rows[0] : null;
  }

  // Nomor revisi BERIKUTNYA untuk sesi ini — satu-satunya sumber kebenaran (Record manual + nama file Export).
  // Record OTOMATIS (auto_export/auto_sph/auto_mandek) yang belum ke Sheet itu cuma draft sistem, bukan
  // keputusan manusia, jadi Record manual MENGAMBIL ALIH draft itu (tetap REV0) alih-alih bikin REV+1.
  // REV baru cuma kalau Record terakhir hasil keputusan manusia (manual) atau sudah ada barisnya di Sheet.
  // Return { revisi, adopt }: adopt = Record auto yang harus ditimpa (atau null).
  async function nextRevisi(sesiId) {
    if (!sesiId || !idOk(sesiId)) return { revisi: 0, adopt: null };
    await settleAutoRecord(sesiId); // jangan hitung revisi selagi auto-record sesi ini masih di tengah jalan
    let rows;
    try {
      rows = await api(`konversi_record?sesi_id=eq.${enc(sesiId)}&select=id,revisi,sumber,synced_to_sheet&order=revisi.desc,created_at.desc&limit=1`);
    } catch (err) {
      // kolom sumber belum ada (migration belum jalan) => belum mungkin ada Record auto, pakai aturan lama
      if (!/sumber/i.test(err.message)) throw err;
      rows = await api(`konversi_record?sesi_id=eq.${enc(sesiId)}&select=id,revisi,synced_to_sheet&order=revisi.desc,created_at.desc&limit=1`);
    }
    const last = rows && rows[0];
    if (!last) return { revisi: 0, adopt: null };
    const isAuto = String(last.sumber || '').startsWith('auto');
    if (isAuto && !last.synced_to_sheet) return { revisi: Number(last.revisi) || 0, adopt: last };
    return { revisi: (Number(last.revisi) || 0) + 1, adopt: null, last };
  }

  // Bikin Record REV0 + item-itemnya lewat RPC record_konversi (atomik: header+item satu transaksi, diserialkan
  // per sesi, unique(sesi_id, revisi)). Sesi yang sudah punya Record -> RPC mengembalikan yang ada (mode 'exists').
  const ringkasSelisih = (v) => v.tidakBisaDiverifikasi ? 'Isi Record tidak bisa diverifikasi ke server.'
    : [v.hanyaDb.length ? `Ada di Record tapi tidak di layar: ${v.hanyaDb.slice(0, 5).join(', ')}.` : '', v.hanyaLokal.length ? `Di layar tapi tidak di Record: ${v.hanyaLokal.slice(0, 5).join(', ')}.` : '', v.qtyBeda.length ? `Qty beda: ${v.qtyBeda.slice(0, 3).map(q => q.kode + ' ' + q.layar + '→' + q.db).join(', ')}.` : ''].filter(Boolean).join(' ');
  S.ringkasSelisihRecord = ringkasSelisih;
  async function createRecord(o) {
    const { kategori, grandTotal } = summarizeItems(o.items, o.swasta);
    const { data, error } = await S.rpc('record_konversi', {
      p_sesi_id: o.sesiId || null, p_permintaan_id: o.permintaanId || null,
      p_tanggal: new Date().toISOString().slice(0, 10),
      p_nama_rs: o.namaRs || 'RS', p_pic_sales: o.namaSales || 'Sales', p_pic_marsup: o.picMarsup || '-',
      p_pagu_total: o.pagu != null ? o.pagu : null,
      p_kategori: kategori, p_grand_total: grandTotal,
      p_notes: o.notes || '', p_link: o.link || '',
      p_items: (o.items || []).map(item => ({
        produk_id: item.produk_id || null,
        kode_produk: item.kode_produk, nama_produk: item.nama_produk, qty: item.qty || 1,
        harga: Number(o.swasta ? (item.harga_swasta || 0) : (item.harga_ekat || 0))
      })),
      p_sumber: o.sumber, p_close_sesi: false
    });
    if (error || !data || data.record_id == null) {
      throw new Error((error && (error.message || error.hint)) || 'Gagal membuat record (cek RPC record_konversi sudah dijalankan).');
    }
    const rows = await api(`konversi_record?id=eq.${enc(data.record_id)}&select=*`);
    if (!rows || !rows[0]) throw new Error('Gagal membuat record.');
    const v = await S.verifikasiRecord(data.record_id, o.items);
    if (!v.ok) {
      console.error('[record] isi tersimpan TIDAK sama dengan potret', data.record_id, v);
      if (S.showToast) S.showToast('Record otomatis tidak sama dengan isi Clipboard', 'error', { detail: ringkasSelisih(v) + ' Cek di Riwayat sebelum dipakai.' });
    }
    return rows[0];
  }

  const once = (key, fn) => {
    if (inflight.has(key)) return inflight.get(key);
    const p = Promise.resolve().then(fn).finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  };

  // Tunggu Record otomatis (Export / SPH / mandek) yang MASIH BERJALAN untuk sesi ini. Export memanggil
  // autoRecordCurrent fire-and-forget; kalau Record manual / Export berikutnya dipencet sebelum POST-nya
  // selesai, nextRevisi() belum melihat baris itu -> Record manual bikin baris sendiri dan auto-record
  // bikin baris kedua (dobel, nomor revisi dan "Perlu tindakan" jadi kacau). Selalu resolve, gak pernah throw.
  function settleAutoRecord(sesiId) {
    const ps = ['cur:' + sesiId, 'id:' + sesiId].map(k => inflight.get(k)).filter(Boolean);
    return ps.length ? Promise.allSettled(ps) : Promise.resolve();
  }

  // Sesi yang LAGI DIBUKA: pakai state layar (clipboard di memori) — lebih baru daripada yang sempat ke-autosave.
  // Dipanggil dari Export dan Record SPH. Null kalau sesi kosong / sudah punya Record.
  function autoRecordCurrent(reason, snapshot) { // snapshot: isi yang sama persis dengan file Export; tanpa itu = S.clipboard saat ini
    const sid = S.currentSesiId;
    if (!sid) return Promise.resolve(null);
    return once('cur:' + sid, async () => {
      const items = snapshot || S.clipboard || [];
      if (!items.length) return null;
      if (await latestRecord(sid)) return null;
      return createRecord({
        sesiId: sid, permintaanId: S.checklistPermintaanId || null,
        namaRs: S.inpRs.value.trim(), namaSales: S.inpSales.value.trim(), picMarsup: S.inpMarsup.value.trim(),
        pagu: typeof S.checklistPagu !== 'undefined' ? S.checklistPagu : null,
        items, swasta: !!S.modeSwastaOutput,
        notes: NOTE[reason] || '', link: S.lastDriveUrl || '', sumber: 'auto_' + reason
      });
    });
  }

  // Sesi mana saja (dari database): dipakai sweep dan Record cepat dari daftar.
  // opts.sumber: default 'auto_<reason>'; Record cepat (aksi manusia) pakai 'manual'.
  // opts.picFallback: nama PIC kalau sesinya gak nyimpen (cuma buat aksi manusia, bukan sweep).
  function autoRecordSesiById(sesiId, reason, opts) {
    const o = opts || {};
    return once('id:' + sesiId, async () => {
      if (!idOk(sesiId)) return null;
      if (await latestRecord(sesiId)) return null;
      const [sesi, items] = await Promise.all([
        api(`${S.SESI_TABLE}?id=eq.${enc(sesiId)}&select=id,nama_rs,nama_sales,pic_marsup,mode_harga_swasta`),
        api(`${S.SESI_ITEM_TABLE}?sesi_id=eq.${enc(sesiId)}&select=kode_produk,nama_produk,qty,tipe,harga_ekat,harga_swasta,produk_id&limit=1000`)
      ]);
      const s = sesi && sesi[0];
      if (!s || !items || !items.length) return null;
      // Gerbang brand untuk Record yang dibuat dari DB (sama aturannya dengan Export/Record di layar, brand-sesi.js).
      // Brand dibaca ULANG dari server. Tidak terbaca = berhenti (fail-closed). Campur brand: aksi MANUSIA (Record cepat) ditanya lewat
      // popup yang sama; sweep tanpa orang (auto_*) TIDAK membuat Record karena tidak ada yang bisa ditanya, dan penolakannya dilaporkan
      // ke pemanggil lewat error ber-kode, bukan ditelan.
      try { await S.segarkanBrand(items.filter((i) => String(i.tipe || '').toUpperCase() !== 'UNIT').map((i) => i.kode_produk)); } catch (_) { /* tetap tidak diketahui -> diblokir */ }
      const a = analisisBrand({ items, brandOf: (k) => S.brandTahu(k) });
      if (!a.ok) throw Object.assign(new Error(`Brand belum terbaca dari server: ${a.tidakDiketahui.slice(0, 5).join(', ')}. Record tidak dibuat; coba lagi sebentar.`), { kode: 'brand_tidak_diketahui' });
      if (a.campur) {
        const manusia = (o.sumber || '') === 'manual';
        if (!manusia) throw Object.assign(new Error('Sesi ini memuat lebih dari satu brand (' + a.grup.map((g) => `${g.brand} ${g.jumlah}`).join(', ') + '). Record otomatis tidak dibuat; Record cepat dari daftar akan menanyakannya.'), { kode: 'brand_campur' });
        const lanjut = await S.showConfirmModal({ title: 'Ada brand lain di sesi ini', text: teksPopupCampur(a, { label: 'Record' }), okText: 'Lanjut Record', cancelText: 'Batal', danger: true, multiline: true });
        if (!lanjut) throw Object.assign(new Error('Record dibatalkan.'), { kode: 'dibatalkan' });
      }
      return createRecord({
        sesiId, namaRs: s.nama_rs, namaSales: s.nama_sales,
        picMarsup: (s.pic_marsup || '').trim() || o.picFallback || '',
        items, swasta: !!s.mode_harga_swasta,
        notes: NOTE[reason] || '', sumber: o.sumber || ('auto_' + reason)
      });
    });
  }

  // Kirim Record ke Google Sheet — payload & record_id (idempotency key Apps Script) SAMA dengan alur Record manual.
  async function sendRecordToSheet(rec) {
    const token = await S.getFreshToken();
    if (!token || token === S.ANON_KEY) throw new Error('Sesi login sudah habis / belum login — silakan login ulang dulu.');
    const payload = {
      tanggal: rec.tanggal, pic_marsup: rec.pic_marsup, pic_sales: rec.pic_sales,
      keyword: rec.nama_rs, rekanan: rec.nama_rs, customer: rec.nama_rs, distributor: rec.nama_rs,
      kategori: rec.kategori, value: rec.grand_total, notes: rec.notes || '', link: rec.link || '',
      record_id: rec.id
    };
    // Batas waktu: Sheet yang gak merespons jangan bikin tombol menggantung selamanya. Kalau habis, pesannya jujur —
    // barisnya BISA SAJA sudah masuk (idempotency key record_id menjaga dobel, tapi tetap cek dulu).
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 45000);
    let res, raw;
    try {
      res = await fetch(S.SHEETS_PROXY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify({ target: 'konversi', data: payload }),
        signal: ctl.signal
      });
      if (res.status === 401) { S.showGate('Sesi kamu habis, silakan masuk lagi.'); throw new Error('Sesi login habis.'); }
      raw = await res.text();
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('Sheet belum merespons dalam 45 detik — barisnya mungkin SUDAH masuk, cek Sheet dulu sebelum coba lagi supaya gak dobel.');
      throw err;
    } finally { clearTimeout(timer); }
    let result;
    try { result = JSON.parse(raw); }
    catch {
      throw new Error((/^\s*<(!doctype|html)/i.test(raw) ? 'Apps Script balikin halaman HTML' : 'Respons Apps Script gak valid: ' + raw.slice(0, 120))
        + ' — baris ini mungkin SUDAH masuk Sheet, cek Sheet dulu sebelum coba lagi supaya gak dobel.');
    }
    if (!result.ok) throw new Error(result.error || 'Gagal menyimpan ke sheet');
    await api(`konversi_record?id=eq.${enc(rec.id)}`, { method: 'PATCH', body: JSON.stringify({ synced_to_sheet: true }) });
    rec.synced_to_sheet = true;
    return rec;
  }
  async function sendRecordToSheetById(recordId) {
    const rows = await api(`konversi_record?id=eq.${enc(recordId)}&select=*`);
    if (!rows || !rows[0]) throw new Error('Record tidak ditemukan.');
    if (rows[0].synced_to_sheet) return rows[0];
    return sendRecordToSheet(rows[0]);
  }

  // Record cepat dari daftar (aksi manusia): pastikan sesi punya Record, opsional langsung ke Sheet.
  // Return { rec, sheetError } — Record yang berhasil tersimpan tetap aman walau Sheet gagal.
  async function quickRecord(sesiId, opts) {
    const o = opts || {};
    let rec = await latestRecord(sesiId);
    if (!rec) {
      const pic = S.picLogin || ''; // PIC = akun login (index.js: applyPicLogin)
      rec = await autoRecordSesiById(sesiId, 'cepat', { sumber: 'manual', picFallback: pic });
    }
    if (!rec) throw new Error('Sesi ini belum punya produk, jadi belum bisa di-Record.');
    let sheetError = null;
    if (o.sheet && !rec.synced_to_sheet) {
      try { await sendRecordToSheet(rec); } catch (err) { sheetError = pesanError(err); }
    }
    return { rec, sheetError };
  }

  // Record otomatis yang ternyata BUKAN transaksi (mis. cuma cek-cek) — dibuang, sesinya tetap ada.
  async function discardAutoRecord(recordId) {
    await api(`konversi_item?konversi_record_id=eq.${enc(recordId)}`, { method: 'DELETE' });
    await api(`konversi_record?id=eq.${enc(recordId)}&sumber=like.auto*&synced_to_sheet=eq.false`, { method: 'DELETE' });
  }

  S.btnBusy = btnBusy;
  S.nextRevisi = nextRevisi;
  S.settleAutoRecord = settleAutoRecord;
  S.autoRecordCurrent = autoRecordCurrent;
  S.summarizeItems = summarizeItems;
  // Baca BALIK item yang benar-benar tersimpan untuk sebuah Record dan bandingkan dengan potret yang dikirim.
  // Mengembalikan { ok, tidakBisaDiverifikasi?, hanyaDb, hanyaLokal, qtyBeda }. Gagal baca = ok:false (tidak pernah dianggap beres).
  S.verifikasiRecord = async function (recordId, items) {
    try {
      const rows = await api(`konversi_item?konversi_record_id=eq.${enc(recordId)}&select=kode_produk,qty&limit=2000`);
      const { selisihDb, adaSelisihDb } = await import('./brand-guard.js');
      const d = selisihDb(items, rows || []);
      return { ok: !adaSelisihDb(d), ...d };
    } catch (e) { return { ok: false, tidakBisaDiverifikasi: true, hanyaDb: [], hanyaLokal: [], qtyBeda: [], galat: String(e && e.message || e) }; }
  };
  S.autoRecordSesiById = autoRecordSesiById;
  S.sendRecordToSheet = sendRecordToSheet;
  S.sendRecordToSheetById = sendRecordToSheetById;
  S.quickRecord = quickRecord;

  // ── Kotak "Perlu tindakan" ────────────────────────────────────────────
  const st = { last: 0, view: null, data: null, open: {}, warn: [], expanded: false };
  const MANDEK_MIN = 2, MANDEK_MAX = 7; // >= 7 hari ditutup sweep, jadi bukan "perlu tindakan" lagi
  // Punyaku = PIC dari akun login + nama lama yang dulu diketik manual (localStorage), supaya record lama tidak hilang dari filter.
  const myNames = () => { let lama = ''; try { lama = localStorage.getItem('pic_marsup_name') || ''; } catch { /* abaikan */ } return namaPicSaya(S.currentUser && S.currentUser.email, lama); };
  const myPic = () => myNames()[0] || '';
  const isMine = (pic) => myNames().some((m) => samePic(pic, m));
  const cnt = (s) => (s[S.SESI_ITEM_TABLE] && s[S.SESI_ITEM_TABLE][0] && s[S.SESI_ITEM_TABLE][0].count) || 0;

  // Tiap query berdiri sendiri: satu gagal (mis. kolom `sumber` belum ada karena migration belum dijalankan)
  // gak boleh bikin seluruh kotak diam — sisanya tetap tampil + ada peringatan yang KELIHATAN.
  const run = (p) => p.then(v => ({ ok: true, v }), e => ({ ok: false, e }));
  async function loadTodoInbox(force) {
    const el = document.getElementById('todo-inbox');
    if (!el) return;
    if (!force && Date.now() - st.last < 3000) return;
    st.last = Date.now();
    try {
      const IT = S.SESI_ITEM_TABLE;
      const U1 = 'konversi_record?synced_to_sheet=eq.false&select=id,sesi_id,revisi,nama_rs,pic_sales,pic_marsup,grand_total,sumber,tanggal&order=created_at.desc&limit=300';
      const [rB, rU, rK] = await Promise.all([
        run(api(`${S.SESI_TABLE}?status=eq.berjalan&select=id,nama_rs,nama_sales,pic_marsup,updated_at,${IT}(count)&order=updated_at.asc&limit=300`)),
        run(api(U1)),
        run(api(`${S.SESI_TABLE}?status=eq.selesai&hasil_order=eq.klik_ekat&select=id,nama_rs,nama_sales,pic_marsup,updated_at,${IT}(count),konversi_record(id)&order=updated_at.desc&limit=300`))
      ]);
      const warn = [];
      let unsynced = rU.ok ? rU.v : [];
      if (!rU.ok) {
        if (/sumber/i.test(rU.e.message)) {
          warn.push('Kolom konversi_record.sumber belum ada — jalankan migration-auto-record.sql di Supabase (Record otomatis belum bisa dibuat sebelum itu).');
          const r2 = await run(api(U1.replace('sumber,', '')));
          if (r2.ok) unsynced = r2.v; else warn.push('Daftar Record belum ke Sheet gagal dimuat: ' + pesanError(r2.e));
        } else warn.push('Daftar Record belum ke Sheet gagal dimuat: ' + pesanError(rU.e));
      }
      if (!rB.ok) warn.push('Daftar sesi berjalan gagal dimuat: ' + pesanError(rB.e));
      if (!rK.ok) warn.push('Daftar klik e-Kat gagal dimuat: ' + pesanError(rK.e));
      const berjalan = rB.ok ? rB.v : [], klik = rK.ok ? rK.v : [];
      const sesiIds = [...new Set((unsynced || []).map(r => r.sesi_id).filter(x => x != null && idOk(x)))].slice(0, 150);
      const allRev = sesiIds.length ? await api(`konversi_record?sesi_id=in.(${sesiIds.join(',')})&select=sesi_id,revisi,synced_to_sheet`).catch(() => []) : [];
      const now = Date.now();
      st.warn = warn;
      st.data = {
        klik: (klik || []).filter(s => !(s.konversi_record || []).length && cnt(s) > 0).map(s => ({ id: s.id, nama: s.nama_rs, pic: s.pic_marsup, sales: s.nama_sales, days: idleDays(s.updated_at, now) })),
        sheet: latestUnsynced(unsynced, allRev).map(r => ({ id: r.id, sesiId: r.sesi_id, nama: r.nama_rs, pic: r.pic_marsup, sales: r.pic_sales, total: r.grand_total, auto: String(r.sumber || '').startsWith('auto'), rev: r.revisi })),
        mandek: (berjalan || []).filter(s => cnt(s) > 0 && idleDays(s.updated_at, now) >= MANDEK_MIN && idleDays(s.updated_at, now) < MANDEK_MAX).map(s => ({ id: s.id, nama: s.nama_rs, pic: s.pic_marsup, sales: s.nama_sales, days: idleDays(s.updated_at, now) })),
        kosong: (berjalan || []).filter(s => cnt(s) === 0 && idleDays(s.updated_at, now) >= MANDEK_MAX).map(s => ({ id: s.id, nama: s.nama_rs, pic: s.pic_marsup, sales: s.nama_sales, days: idleDays(s.updated_at, now) }))
      };
      renderTodo();
    } catch (err) {
      console.warn('Perlu tindakan gagal dimuat:', err);
    }
  }
  S.loadTodoInbox = loadTodoInbox;

  // Di layout sidebar baris subtab di dalam halaman disembunyikan, jadi badge angka juga dipasang di item
  // sidebar "Konversi Berjalan". Nav dirender ulang tiap pindah route — badge dipasang lagi tiap kotak ini dimuat.
  function setNavBadge(n) {
    try {
      const a = document.querySelector('.pw-nav-subitem[data-module="konversian"][data-sub="sesi"]');
      if (!a) return;
      let b = a.querySelector('.pw-nav-badge-todo');
      if (!n) { if (b) b.remove(); return; }
      if (!b) {
        b = document.createElement('span');
        b.className = 'pw-nav-badge-todo';
        b.style.cssText = 'margin-left:auto;min-width:18px;height:18px;padding:0 5px;font-size:10.5px;font-weight:700;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:var(--warning-bg,#fff7e6);color:var(--warning,#b45309);border:1px solid var(--warning-border,#f5d9a8)';
        a.appendChild(b);
      }
      b.textContent = String(n);
      b.title = 'Perlu tindakan';
    } catch { /* badge opsional */ }
  }
  function viewOf() { return st.view || (myPic() ? 'mine' : 'all'); }
  function renderTodo() {
    const el = document.getElementById('todo-inbox');
    const badge = document.getElementById('todo-badge');
    if (!el || !st.data) return;
    const mine = myPic(), v = viewOf();
    const pick = (arr) => (v === 'mine' && mine) ? arr.filter(x => isMine(x.pic)) : arr;
    const G = {
      klik: pick(st.data.klik), sheet: pick(st.data.sheet), mandek: pick(st.data.mandek), kosong: pick(st.data.kosong)
    };
    const total = G.klik.length + G.sheet.length + G.mandek.length + G.kosong.length;
    const allTotal = st.data.klik.length + st.data.sheet.length + st.data.mandek.length + st.data.kosong.length;
    if (badge) { badge.textContent = total; badge.style.display = total ? 'inline-block' : 'none'; }
    setNavBadge(total);
    const warnHtml = (st.warn || []).length ? `<div class="todo-warn"><i class="ti ti-alert-triangle"></i> ${st.warn.map(esc).join('<br>')}</div>` : '';
    // gak ada yang perlu dikerjain & gak ada masalah muat = gak ada kotak (gak nambah keribetan); masalah muat SELALU ditampilkan.
    if (!allTotal && !warnHtml) { el.innerHTML = ''; el.style.display = 'none'; return; }
    el.style.display = 'block';
    const meta = (x) => [x.sales, x.pic ? 'PIC ' + x.pic : '', x.days != null ? x.days + ' hari lalu' : ''].filter(Boolean).map(esc).join(' · ');
    const btn = (act, id, label, icon, extra) => `<button type="button" class="rc-act" data-todo="${act}" data-id="${esc(id)}" ${extra || ''}><i class="ti ${icon}"></i><span>${label}</span></button>`;
    // Satu aksi terlihat per baris; sisanya di menu ⋯ (pola menu baris sesi, dipasang lewat S.pasangMenuBaris).
    const item = (list) => list.map((h) => h.replace('<button ', '<button role="menuitem" ')).join('');
    const row = (x, [utama, ...lain], extra) => `<div class="todo-row"><div class="todo-main"><div class="todo-name">${esc(x.nama || '(Nama RS belum diisi)')}${extra || ''}</div><div class="todo-sub">${meta(x)}</div></div><div class="todo-acts">${utama.replace('class="rc-act"', 'class="rc-act todo-utama"')}${lain.length ? `<div class="sb-menu-wrap"><button type="button" class="sb-titik" aria-haspopup="menu" aria-expanded="false" aria-label="Aksi lain" title="Aksi lain"><i class="ti ti-dots"></i></button><div class="sb-menu" role="menu">${item(lain)}</div></div>` : ''}</div></div>`;
    const group = (key, title, hint, list, mk) => {
      if (!list.length) return '';
      const shown = st.open[key] ? list : list.slice(0, 5);
      return `<div class="todo-group"><div class="todo-group-title">${title} <span class="todo-n">${list.length}</span> <span class="prj-hint">${hint}</span></div>
        ${shown.map(mk).join('')}
        ${list.length > 5 ? `<button type="button" class="toggle-btn" data-todo="more" data-key="${key}">${st.open[key] ? 'Sembunyikan' : `Lihat ${list.length - 5} lagi`}</button>` : ''}</div>`;
    };
    const rincian = [
      [G.klik, 'klik belum di-Record'], [G.sheet, 'belum ke Sheet'], [G.mandek, 'mandek'], [G.kosong, 'kosong']
    ].filter(([l]) => l.length).map(([l, t]) => `${l.length} ${t}`).join(' · ') || `${allTotal} milik orang lain`;
    // Peringatan gagal muat di luar bagian yang dilipat: harus selalu terlihat.
    el.innerHTML = warnHtml + (!allTotal ? '' : `<div class="todo-box">
      <button type="button" class="todo-bar" data-todo="toggle" aria-expanded="${st.expanded}" aria-controls="todo-isi">
        <span class="todo-dot${total ? '' : ' nol'}"></span><b>${total} perlu tindakan</b><span class="todo-rincian" title="${rincian}">${rincian}</span><i class="ti ti-chevron-down"></i>
      </button>
      <div class="todo-isi" id="todo-isi"${st.expanded ? '' : ' hidden'}>
        ${mine ? `<div class="todo-head"><button type="button" class="toggle-btn ${v === 'mine' ? 'on' : ''}" data-todo="view" data-v="mine">Punyaku</button><button type="button" class="toggle-btn ${v === 'all' ? 'on' : ''}" data-todo="view" data-v="all">Semua</button></div>` : ''}
        ${total ? '' : `<div class="prj-hint todo-kosong">Tidak ada yang perlu kamu tindak lanjuti. ${allTotal} item milik orang lain — pilih "Semua" untuk melihat.</div>`}
        ${group('klik', 'Klik e-Kat tapi belum di-Record', 'konversi ini sudah terbukti jadi — prioritas', G.klik, x => row(x, [btn('qrec', x.id, 'Record cepat', 'ti-file-check'), btn('qrec-sheet', x.id, '+ Sheet', 'ti-cloud-upload'), btn('open', x.id, 'Buka', 'ti-external-link')]))}
        ${group('sheet', 'Record belum dikirim ke Sheet', '', G.sheet, x => row(x, [btn('sheet', x.id, 'Kirim ke Sheet', 'ti-cloud-upload'), ...(x.auto ? [btn('discard', x.id, 'Bukan transaksi', 'ti-trash', 'title="Hapus Record otomatis ini; sesinya tetap ada"')] : []), ...(x.sesiId ? [btn('open', x.sesiId, 'Buka', 'ti-external-link')] : [])], (x.auto ? ' <span class="prj-st prj-st-amb">otomatis</span>' : '') + (x.rev ? ' <span class="prj-hint">REV' + esc(x.rev) + '</span>' : '')))}
        ${group('mandek', `Mandek ${MANDEK_MIN}+ hari`, `ditutup otomatis di hari ke-${MANDEK_MAX}`, G.mandek, x => row(x, [btn('open', x.id, 'Buka', 'ti-external-link')]))}
        ${group('kosong', `Sesi kosong ${MANDEK_MAX}+ hari`, 'tidak ada produk', G.kosong, x => row(x, [btn('delete', x.id, 'Hapus', 'ti-trash', `data-nama="${esc(x.nama || '')}"`)]))}
      </div>
    </div>`);
    if (S.pasangMenuBaris) S.pasangMenuBaris(el);
  }

  const todoBox = document.getElementById('todo-inbox');
  if (todoBox) todoBox.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-todo]'); if (!b) return;
    const act = b.dataset.todo, id = b.dataset.id;
    try {
      if (act === 'toggle') { // tanpa gambar ulang: tombol yang lagi sibuk tetap utuh
        st.expanded = !st.expanded;
        b.setAttribute('aria-expanded', String(st.expanded));
        document.getElementById('todo-isi').hidden = !st.expanded;
        return;
      }
      if (act === 'view') { st.view = b.dataset.v; return renderTodo(); }
      if (act === 'more') { st.open[b.dataset.key] = !st.open[b.dataset.key]; return renderTodo(); }
      if (act === 'open') return S.openSesi(id);
      if (act === 'delete') return S.deleteSesi(id, b.dataset.nama || '', b);
      const withSheet = act === 'qrec-sheet' || act === 'sheet';
      if (act === 'discard' && !(await S.showConfirmModal({ title: 'Bukan transaksi', text: 'Hapus Record otomatis ini? Sesinya tetap ada, hanya Record-nya yang dibuang.', okText: 'Ya, hapus Record' }))) return;
      // Aksi dari menu ⋯: status sibuk ditaruh di tombol baris yang terlihat, dan seluruh baris dikunci.
      const baris = b.closest('.todo-row');
      const busy = btnBusy(baris.querySelector('.todo-utama'), withSheet ? 'Mengirim ke Sheet…' : act === 'discard' ? 'Menghapus…' : 'Menyimpan…');
      const kunci = baris.querySelectorAll('button:not(.todo-utama)');
      kunci.forEach((k) => { k.disabled = true; });
      const restore = () => { busy(); kunci.forEach((k) => { k.disabled = false; }); };
      if (withSheet) S.showToast('Mengirim ke Sheet… (bisa beberapa detik)');
      b._restore = restore;
      if (act === 'qrec' || act === 'qrec-sheet') {
        const { sheetError } = await quickRecord(id, { sheet: act === 'qrec-sheet' });
        if (sheetError) S.showToast('Record tersimpan, tapi Sheet gagal', 'warning', { detail: sheetError });
        else S.showToast(act === 'qrec-sheet' ? 'Record tersimpan dan terkirim ke Sheet' : 'Record tersimpan');
      } else if (act === 'sheet') {
        await sendRecordToSheetById(id);
        S.showToast('Terkirim ke Sheet ✓');
      } else if (act === 'discard') {
        await discardAutoRecord(id);
        S.showToast('Record otomatis dihapus.');
      }
      await loadTodoInbox(true);
      if (typeof S.loadRiwayatList === 'function' && S.subtabRiwayat && S.subtabRiwayat.classList.contains('active')) S.loadRiwayatList(true);
    } catch (err) {
      S.showToast('Gagal: ' + pesanError(err), 'error');
      if (b._restore) b._restore(); else b.disabled = false;
    }
  });
}