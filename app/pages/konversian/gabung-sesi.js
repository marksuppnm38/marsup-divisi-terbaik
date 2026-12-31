// UI + data "Gabung sesi", dipakai SPH dan Export Excel. Pilihan disimpan per sesi aktif; produk dan qty di sesi asal tidak diubah (hanya link e-Katalog yang bisa disegarkan).
import { pesanError } from '../../../shared/pesan-error.js';
import { gabungItem, gabungKebutuhan, ATURAN } from './gabung-sesi-logic.js';
import { susunSummary, untukCetak, summaryAktif, kebutuhanBelumDitawarkan } from './summary-logic.js';
import { bukaEditorSummary } from './summary-editor.js';
import { analisisBrand, teksPopupCampur, kenaDikotomi } from './brand-sesi.js';

export function buatGabungSesi(S) {
  let sumber = [];       // [{ id, nama, items }]
  let aturan = {};
  let summary = {};      // susunan & editan summary SPH (lihat summary-logic.js)
  let menyimpan = Promise.resolve();
  let belumTersimpan = null; // id sesi yang simpan ke servernya gagal: jangan ditimpa data lama
  const butuhLain = new Map(); // id sesi sumber -> { items, sections } Kebutuhan RS-nya
  let generasi = 0;      // naik saat sesi berganti: hasil fetch lama dibuang
  let pemilik = null;    // id sesi aktif yang memiliki pilihan di atas
  let kolomAda = true;   // false = migration belum dijalankan, simpan di browser saja

  const idAktif = () => S.currentSesiId || null;
  const kunciLokal = (id) => `gabung-sesi:${id}`;
  const milikSesiIni = () => pemilik === idAktif();

  const host = () => document.getElementById('sph-sumber');
  const el = (tag, props = {}, ...anak) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...anak);
    return n;
  };
  const hargaKey = () => (S.modeSwastaOutput ? 'harga_swasta' : 'harga_ekat');
  const hitung = (utama = S.clipboard) => gabungItem({ utama, sumber: milikSesiIni() ? sumber : [], aturan, hargaKey: hargaKey() });
  const namaSesi = (s) => `${s.nama_rs || 'Tanpa nama RS'}${s.nama_sales ? ' · ' + s.nama_sales : ''}`;

  async function ambilItem(id) {
    const res = await S.sesiFetch(`${S.SESI_ITEM_TABLE}?sesi_id=eq.${encodeURIComponent(id)}&select=*&limit=2000`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return (await res.json()).map(S.mapSesiItemRowToClipItem);
  }

  async function ambilKebutuhan(s) {
    const { data, error } = await S.rpc('get_permintaan_by_sesi', { p_sesi_id: s.id });
    if (error) throw new Error(`Kebutuhan RS "${s.nama}" gagal dibaca`);
    const items = data?.items || [];
    items.forEach((it) => { it.matched_items = S.normalizeMatchedItems(it); });
    return { items, sections: data?.sections || [] };
  }
  async function muatKebutuhan(daftar) {
    const hasil = await Promise.all(daftar.map(ambilKebutuhan));
    daftar.forEach((s, n) => butuhLain.set(String(s.id), hasil[n]));
  }

  function ubah() { pemilik = idAktif(); render(); menyimpan = simpan(); S.gabungOnUbah?.(); }

  const punyaku = () => (milikSesiIni() ? { sumber, summary } : { sumber: [], summary: {} });
  function bagian(utama = S.clipboard) {
    const sec = (S.checklistSections || []);
    // Nama RS tiap sesi sering sudah berisi nama ruangnya (mis. "RS X - ICU"): jadi judul bawaan kelompok, dan nama lengkap
    // (+ sales) ditampilkan di editor sebagai keterangan sumber. Sebelumnya cuma "Kebutuhan 1, 2, ...".
    const rsSaja = (nama) => String(nama || '').split(' · ')[0].trim();
    const namaUtama = String(S.inpRs?.value || '').trim();
    return [{ sid: 'utama', judulAwal: sec.length === 1 ? sec[0].nama_section : namaUtama, nama: namaUtama ? `${namaUtama} (sesi ini)` : 'Sesi ini', items: utama, kebutuhan: S.checklistItems },
      ...punyaku().sumber.map((s) => ({ sid: s.id, judulAwal: rsSaja(s.nama), nama: s.nama, items: s.items, kebutuhan: butuhLain.get(String(s.id))?.items }))];
  }

  async function bukaEditor() {
    const gen = generasi;
    try { await muatKebutuhan(punyaku().sumber); }
    catch (e) { S.showToast(pesanError(e), 'warning'); }
    if (gen !== generasi || document.querySelector('.se-dialog')) return;
    if (!S.clipboard.length && !punyaku().sumber.length) return S.showToast('Clipboard masih kosong', 'warning');
    bukaEditorSummary({
      bagian: bagian(), state: punyaku().summary, hargaKey: hargaKey(), rupiah: S.rupiah, toast: S.showToast,
      saranJudul: (S.checklistSections || []).map((s) => s.nama_section).filter(Boolean),
      onSimpan: (baru) => {
        if (gen !== generasi) return;
        if (!milikSesiIni()) { sumber = []; aturan = {}; }
        summary = baru; ubah();
      },
    });
  }

  async function simpan() {
    const id = idAktif();
    if (!id) return;
    const nilai = { sumber: sumber.map(({ id: sid, nama }) => ({ id: sid, nama })), aturan, summary };
    try { localStorage.setItem(kunciLokal(id), JSON.stringify(nilai)); } catch (_) { /* penyimpanan browser penuh / diblokir */ }
    if (!kolomAda) return;
    try {
      const res = await S.sesiFetch(`${S.SESI_TABLE}?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ gabung_sesi: nilai }) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      belumTersimpan = null;
    } catch (_) { belumTersimpan = id; S.showToast('Pilihan gabungan hanya tersimpan di browser ini', 'warning'); }
  }

  // Baca ulang pilihan milik sesi aktif (server dulu, supaya pilihan rekan ikut). Gagal = throw.
  async function muat() {
    const id = idAktif();
    const gen = generasi;
    if (!id) return;
    await menyimpan;
    if (belumTersimpan === id && pemilik === id) return;
    let nilai;
    const res = await S.sesiFetch(`${S.SESI_TABLE}?id=eq.${encodeURIComponent(id)}&select=gabung_sesi`);
    if (res.ok) { kolomAda = true; nilai = (await res.json())[0]?.gabung_sesi; }
    else {
      const e = await res.json().catch(() => ({}));
      if (!String(e.message || '').includes('gabung_sesi')) throw new Error('HTTP ' + res.status);
      kolomAda = false;
      try { nilai = JSON.parse(localStorage.getItem(kunciLokal(id))); } catch (_) { nilai = null; }
    }
    const baru = await Promise.all((nilai?.sumber || []).map(async (s) => ({ ...s, items: await ambilItem(s.id) })));
    if (gen !== generasi || id !== idAktif()) return;
    // Gagal di sini tidak fatal: siapkan() membaca ulang dan membatalkan kalau tetap gagal.
    if (nilai?.summary?.kebutuhan) await muatKebutuhan(baru).catch(() => {});
    if (gen !== generasi || id !== idAktif()) return;
    pemilik = id;
    sumber = baru;
    aturan = nilai?.aturan || {};
    summary = nilai?.summary || {};
    render();
  }

  const rupiah = (items) => S.rupiah(items.reduce((t, x) => t + (Number(x[hargaKey()]) || 0) * (Number(x.qty) || 1), 0));
  const isi = (id, teks) => { const n = document.getElementById(id); if (n) n.textContent = teks; };

  async function aturKolomKebutuhan(nyala) {
    const gen = generasi;
    try {
      await muat(); // jangan menimpa pilihan tersimpan yang belum sempat termuat
      if (gen !== generasi) return;
      if (!milikSesiIni()) { sumber = []; aturan = {}; summary = {}; }
      if (nyala) await muatKebutuhan(sumber);
    } catch (_) { render(); return S.showToast('Kebutuhan RS gagal dimuat, coba lagi', 'error'); }
    if (gen !== generasi) return;
    summary = { ...summary, kebutuhan: nyala };
    ubah();
  }

  function opsiKebutuhan() {
    const nyala = !!punyaku().summary.kebutuhan;
    const cek = el('input', { type: 'checkbox', checked: nyala, onchange: (e) => aturKolomKebutuhan(e.target.checked) });
    let ket = 'PPK melihat item yang diminta di samping produk yang ditawarkan.';
    if (nyala) {
      const semua = bagian();
      const cetak = untukCetak(susunSummary(semua, punyaku().summary, hargaKey()));
      const rows = cetak.flatMap((k) => k.rows);
      const belum = kebutuhanBelumDitawarkan(semua, cetak).length;
      ket = `${rows.filter((r) => r.butuh).length} dari ${rows.length} produk punya keterangan kebutuhan.`
        + (belum ? ` ${belum} permintaan belum ada produknya, tidak tercetak.` : '');
    }
    return el('label', { className: 'gs-kebutuhan' }, cek,
      el('span', {}, el('strong', { textContent: 'Tampilkan kebutuhan RS di tabel SPH' }), el('small', { textContent: ket })));
  }

  function render() {
    const h = host();
    if (!h) return;
    const { items, duplikat } = hitung();
    const n = milikSesiIni() ? sumber.length : 0;
    const asal = n ? `dari ${n + 1} sesi` : 'dari sesi ini';
    const info = el('div', {}, el('strong', { textContent: `${items.length} produk ${asal}` }));
    const pisah = summaryAktif(punyaku().summary, n + 1);
    const model = pisah ? susunSummary(bagian(), punyaku().summary, hargaKey()) : null;
    const cetak = model ? untukCetak(model) : null;
    const jumlah = cetak ? cetak.reduce((t, k) => t + k.rows.length, 0) : items.length;
    if (cetak) info.append(el('small', { textContent: `${cetak.length} summary terpisah` }));
    else if (duplikat.length) info.append(el('small', { className: 'gs-warn', textContent: `${duplikat.length} produk kembar, cek qty-nya` }));
    h.replaceChildren(el('div', { className: 'gs-ringkas' }, info,
      el('span', { className: 'gs-aksi' },
        el('button', { type: 'button', className: 'gs-btn', textContent: 'Atur sumber', onclick: bukaPemilih }),
        el('button', { type: 'button', className: 'gs-btn gs-utama', textContent: 'Edit summary', onclick: bukaEditor }))), opsiKebutuhan());
    isi('sph-item-count', String(jumlah));
    isi('sph-item-asal', asal);
    isi('sph-total', `${jumlah} produk · ${model ? S.rupiah(model.total) : rupiah(items)}`);
  }

  // Kata pembeda nama RS, untuk menaruh sesi RS yang sama di atas.
  const kata = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['rsu', 'rsud', 'rumah', 'sakit', 'regional', 'kota', 'umum', 'daerah'].includes(w));

  function bukaPemilih() {
    if (!milikSesiIni()) { sumber = []; aturan = {}; summary = {}; pemilik = idAktif(); }
    const gen = generasi;
    let draf = sumber.slice();
    const drafAturan = { ...aturan };
    const kataRs = kata(S.inpRs?.value);
    const miripRs = (r) => kata(r.nama_rs).filter((w) => kataRs.includes(w)).length >= Math.min(2, kataRs.length || 2);
    const cari = el('input', { type: 'search', placeholder: 'Cari nama RS', autocomplete: 'off' });
    cari.setAttribute('aria-label', 'Cari sesi');
    const hasil = el('div', { className: 'gs-hasil' });
    const kanan = el('div', { className: 'gs-kanan' });
    const pakai = el('button', { type: 'button', className: 'gs-btn gs-utama', onclick: () => {
      if (gen !== generasi) return dlg.close();
      sumber = draf; aturan = drafAturan; dlg.close(); ubah();
    } });
    const dlg = el('dialog', { className: 'gs-dialog' },
      el('h3', { textContent: 'Atur sumber produk' }),
      el('div', { className: 'gs-kolom' }, el('div', {}, cari, hasil), kanan),
      el('div', { className: 'gs-kaki' }, el('button', { type: 'button', className: 'gs-btn', textContent: 'Batal', onclick: () => dlg.close() }), pakai));
    dlg.addEventListener('close', () => dlg.remove());

    function ringkas() {
      const { items, duplikat } = gabungItem({ utama: S.clipboard, sumber: draf, aturan: drafAturan, hargaKey: hargaKey() });
      pakai.textContent = `Pakai ${items.length} produk`;
      kanan.replaceChildren(el('strong', { textContent: 'Hasil gabungan' }),
        el('small', { textContent: `Sesi ini ${S.clipboard.length} produk + ${draf.length} sesi lain = ${items.length} produk, ${rupiah(items)}` }),
        ...draf.map((s) => el('div', { className: 'gs-baris' }, el('span', { textContent: `${s.nama} (${s.items.length})` }),
          el('button', { type: 'button', className: 'gs-btn', textContent: 'Lepas', onclick: () => {
            draf = draf.filter((x) => x !== s);
            const cek = hasil.querySelector(`input[data-id="${s.id}"]`);
            if (cek) cek.checked = false;
            ringkas();
          } }))));
      if (duplikat.length) kanan.append(el('strong', { className: 'gs-warn', textContent: `${duplikat.length} produk kembar` }));
      duplikat.forEach((d) => {
        const pilih = el('select', { onchange: (e) => { drafAturan[d.kode] = e.target.value; ringkas(); } },
          ...Object.entries(ATURAN).map(([v, t]) => new Option(t, v)));
        pilih.value = d.aturan;
        pilih.setAttribute('aria-label', `Aturan qty ${d.kode}`);
        kanan.append(el('div', { className: 'gs-baris' }, el('span', {},
          el('span', { textContent: `${d.kode} ${d.nama || ''}` }),
          el('small', { textContent: `${d.rincian.map((r) => r.qty).join(' dan ')}, jadi ${d.hasil}${d.bedaHarga ? '. Harga beda, dipakai baris pertama' : ''}` })), pilih));
      });
    }

    function opsi(r) {
      const cek = el('input', { type: 'checkbox', checked: draf.some((s) => String(s.id) === String(r.id)) });
      cek.dataset.id = r.id;
      cek.onchange = async () => {
        if (!cek.checked) { draf = draf.filter((s) => String(s.id) !== String(r.id)); return ringkas(); }
        cek.disabled = pakai.disabled = true;
        try {
          const items = await ambilItem(r.id);
          if (!draf.some((s) => String(s.id) === String(r.id))) draf.push({ id: r.id, nama: namaSesi(r), items });
        } catch (_) { cek.checked = false; S.showToast('Isi sesi gagal dimuat, coba lagi', 'error'); }
        cek.disabled = pakai.disabled = false;
        ringkas();
      };
      return el('label', { className: 'gs-opsi' }, cek, el('span', {},
        // label hanya untuk memilih; s.nama (jadi judul kelompok di SPH) tetap tanpa label
        el('strong', { textContent: r.label ? `${namaSesi(r)} (${r.label})` : namaSesi(r) }),
        el('small', { textContent: `${r[S.SESI_ITEM_TABLE][0].count} produk, ${r.status}, diubah ${new Date(r.updated_at).toLocaleDateString('id-ID', { dateStyle: 'medium' })}` })));
    }

    async function ambilDaftar(q) {
      const res = await S.sesiFetch(`${S.SESI_TABLE}?select=id,nama_rs,label,nama_sales,status,updated_at,${S.SESI_ITEM_TABLE}(count)`
        + (q ? `&or=${encodeURIComponent(`(nama_rs.ilike.*${q}*,label.ilike.*${q}*)`)}` : '') + '&order=updated_at.desc&limit=30');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }

    let urutan = 0;
    async function muatDaftar() {
      const ini = ++urutan;
      hasil.textContent = 'Memuat…';
      const q = cari.value.replace(/[*%,()\\"]/g, ' ').trim();
      try {
        const khas = [...kataRs].sort((x, y) => y.length - x.length)[0];
        const [serupa, baru] = await Promise.all([!q && khas ? ambilDaftar(khas) : [], ambilDaftar(q)]);
        if (ini !== urutan) return;
        const rows = [...new Map([...serupa, ...baru].map((r) => [String(r.id), r])).values()]
          .filter((r) => String(r.id) !== String(S.currentSesiId) && r[S.SESI_ITEM_TABLE]?.[0]?.count > 0);
        const sama = rows.filter(miripRs), lain = rows.filter((r) => !miripRs(r));
        hasil.replaceChildren(
          ...(sama.length ? [el('small', { textContent: 'RS yang sama' }), ...sama.map(opsi)] : []),
          ...(lain.length ? [el('small', { textContent: 'Sesi lain' }), ...lain.map(opsi)] : []));
        if (!rows.length) hasil.textContent = 'Tidak ada sesi lain yang cocok. Konversikan dokumennya di sesi baru, lalu gabungkan di sini.';
      } catch (_) { if (ini === urutan) hasil.textContent = 'Daftar sesi gagal dimuat. Tutup lalu buka lagi.'; }
    }
    let tunda;
    cari.addEventListener('input', () => { clearTimeout(tunda); tunda = setTimeout(muatDaftar, 250); });
    document.body.append(dlg);
    dlg.showModal();
    ringkas();
    muatDaftar();
  }

  // Dipanggil saat Generate / Export. utama = potret Clipboard yang sudah lolos pemeriksaan.
  // Return { items, sumber }, atau null kalau harus batal (fail-closed).
  async function siapkan(utama, label = 'SPH') {
    const gen = generasi;
    try {
      await muat();
      if (!milikSesiIni() || !sumber.length) return { items: utama, sumber: [], bagian: bagian(utama), kebutuhanGabung: S.checklistItems, summary: punyaku().summary };
      const kosong = sumber.find((s) => !s.items.length);
      if (kosong) { S.showToast(`Sesi "${kosong.nama}" sudah kosong atau terhapus. Lepas dulu di tab Buat SPH.`, 'error'); return null; }
      // Item sesi LAIN: data terbaru (termasuk harga) hanya dibenahi di memori untuk output ini (simpan:false), tidak menulis ke baris sesi sumber.
      await S.segarkanDariMaster(sumber.flatMap((s) => s.items), { link: !S.modeSwastaOutput, nama: true, penuh: true, simpan: false });
      if (summary.kebutuhan) await muatKebutuhan(sumber);
      if (gen !== generasi) return null;
    } catch (_) { S.showToast(`Sesi gabungan gagal dibaca, ${label} tidak dibuat`, 'error'); return null; }
    const { items } = hitung(utama);
    render();
    try { await S.segarkanBrand(items.filter(kenaDikotomi).map((i) => i.kode_produk)); } catch (_) { /* diblokir di bawah */ }
    const a = analisisBrand({ items, brandOf: (k) => S.brandTahu(k) });
    if (!a.ok) { S.showToast(`Brand sebagian produk belum terbaca, ${label} tidak dibuat`, 'error'); return null; }
    if (a.campur && !(await S.showConfirmModal({ title: 'Ada brand lain di gabungan', text: teksPopupCampur(a, { label }), okText: `Lanjut ${label}`, cancelText: 'Batal', danger: true, multiline: true }))) return null;
    if (gen !== generasi) return null;
    const semua = bagian(utama);
    const kebutuhanGabung = gabungKebutuhan([{ items: S.checklistItems, sections: S.checklistSections },
      ...sumber.map((s) => butuhLain.get(String(s.id)) || { items: [], sections: [] })], aturan).items;
    return { items, sumber: sumber.slice(), bagian: semua, kebutuhanGabung, summary };
  }

  // Kebutuhan RS gabungan untuk Export Excel. Gagal baca salah satu = throw.
  async function kebutuhan(sumberDipakai) {
    const utama = { items: S.checklistItems, sections: S.checklistSections };
    if (!sumberDipakai.length) return utama;
    const lain = await Promise.all(sumberDipakai.map(ambilKebutuhan));
    return gabungKebutuhan([utama, ...lain], aturan);
  }

  // Dipakai pintu masuk dari daftar sesi (gabung-pilih.js): menambah, tidak mengganti sumber yang sudah ada.
  async function tambahSumber(ids) {
    const gen = generasi;
    await muat();
    if (!milikSesiIni()) { sumber = []; aturan = {}; summary = {}; }
    const baru = ids.map(String).filter((id) => id !== String(idAktif()) && !sumber.some((s) => String(s.id) === id));
    const res = baru.length ? await S.sesiFetch(`${S.SESI_TABLE}?id=in.(${baru.map(encodeURIComponent).join(',')})&select=id,nama_rs,nama_sales`) : null;
    if (res && !res.ok) throw new Error('HTTP ' + res.status);
    const rows = res ? await res.json() : [];
    if (rows.length !== baru.length) throw new Error('Sebagian sesi sudah tidak ada');
    const tambah = await Promise.all(rows.map(async (r) => ({ id: r.id, nama: namaSesi(r), items: await ambilItem(r.id) })));
    if (gen !== generasi) throw new Error('Sesi berganti');
    sumber = [...sumber, ...tambah];
    ubah();
    await menyimpan;
  }

  return {
    render, siapkan, kebutuhan, tambahSumber,
    buka: () => muat().catch(() => S.showToast('Pilihan gabungan gagal dimuat', 'warning')),
    reset() { generasi++; pemilik = null; sumber = []; aturan = {}; summary = {}; document.querySelector('.se-dialog')?.close(); document.querySelector('.gs-dialog')?.close(); render(); },
  };
}
