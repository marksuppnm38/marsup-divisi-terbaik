// UI + data "Gabung sesi", dipakai SPH dan Export Excel. Pilihan disimpan per sesi aktif; produk dan qty di sesi asal tidak diubah (hanya link e-Katalog yang bisa disegarkan).
import { gabungItem, gabungKebutuhan, ATURAN } from './gabung-sesi-logic.js';
import { analisisBrand, teksPopupCampur, kenaDikotomi } from './brand-sesi.js';

export function buatGabungSesi(S) {
  let sumber = [];       // [{ id, nama, items }]
  let aturan = {};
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

  function ubah() { pemilik = idAktif(); render(); simpan(); S.gabungOnUbah?.(); }

  async function simpan() {
    const id = idAktif();
    if (!id) return;
    const nilai = { sumber: sumber.map(({ id: sid, nama }) => ({ id: sid, nama })), aturan };
    try { localStorage.setItem(kunciLokal(id), JSON.stringify(nilai)); } catch (_) { /* penyimpanan browser penuh / diblokir */ }
    if (!kolomAda) return;
    try {
      const res = await S.sesiFetch(`${S.SESI_TABLE}?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ gabung_sesi: nilai }) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
    } catch (_) { S.showToast('Pilihan gabungan hanya tersimpan di browser ini', 'warning'); }
  }

  // Baca ulang pilihan milik sesi aktif (server dulu, supaya pilihan rekan ikut). Gagal = throw.
  async function muat() {
    const id = idAktif();
    const gen = generasi;
    if (!id) return;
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
    pemilik = id;
    sumber = baru;
    aturan = nilai?.aturan || {};
    render();
  }

  function render() {
    const h = host();
    if (!h) return;
    const { items, duplikat } = hitung();
    const baris = (nama, jumlah, aksi) => el('li', {},
      el('span', { className: 'gs-nama', textContent: nama }),
      el('span', { className: 'gs-jml', textContent: `${jumlah} produk` }), ...(aksi ? [aksi] : []));
    const daftar = el('ul', { className: 'gs-daftar' }, baris('Sesi yang sedang dibuka', S.clipboard.length));
    const aktif = milikSesiIni() ? sumber : [];
    aktif.forEach((s) => daftar.append(baris(s.nama, s.items.length, el('button', {
      type: 'button', className: 'gs-hapus', textContent: 'Lepas',
      onclick: () => { sumber = sumber.filter((x) => x !== s); ubah(); },
    }))));
    h.replaceChildren(daftar, el('button', { type: 'button', className: 'gs-tambah', textContent: 'Gabung sesi lain', onclick: bukaPemilih }));
    if (aktif.length) h.append(el('p', { className: 'gs-total', textContent: `${items.length} produk akan masuk SPH dan Export Excel` }));
    if (duplikat.length) {
      const box = el('div', { className: 'gs-dup' }, el('p', { textContent: `${duplikat.length} produk ada di lebih dari satu sesi. Cek qty-nya.` }));
      duplikat.forEach((d) => {
        const pilih = el('select', { onchange: (e) => { aturan[d.kode] = e.target.value; ubah(); } },
          ...Object.entries(ATURAN).map(([v, t]) => new Option(t, v)));
        pilih.value = d.aturan;
        pilih.setAttribute('aria-label', `Aturan qty ${d.kode}`);
        box.append(el('div', { className: 'gs-dup-baris' },
          el('div', {},
            el('strong', { textContent: `${d.kode} ${d.nama || ''}` }),
            el('small', { textContent: `${d.rincian.map((r) => r.qty).join(' dan ')}, jadi ${d.hasil}${d.bedaHarga ? '. Harga beda: dipakai harga baris pertama' : ''}` })),
          pilih));
      });
      h.append(box);
    }
    const hitungEl = document.getElementById('sph-item-count');
    if (hitungEl) hitungEl.textContent = String(items.length);
  }

  function bukaPemilih() {
    if (!milikSesiIni()) { sumber = []; aturan = {}; pemilik = idAktif(); }
    const gen = generasi;
    const cari = el('input', { type: 'search', placeholder: 'Cari nama RS', autocomplete: 'off' });
    const hasil = el('div', { className: 'gs-hasil' });
    const dlg = el('dialog', { className: 'gs-dialog' },
      el('h3', { textContent: 'Pilih sesi untuk digabung' }), cari, hasil,
      el('button', { type: 'button', className: 'gs-tutup', textContent: 'Tutup', onclick: () => dlg.close() }));
    dlg.addEventListener('close', () => dlg.remove());
    let urutan = 0;
    async function muat() {
      const ini = ++urutan;
      hasil.textContent = 'Memuat…';
      const q = cari.value.replace(/[*%,()\\"]/g, ' ').trim();
      try {
        const res = await S.sesiFetch(`${S.SESI_TABLE}?select=id,nama_rs,nama_sales,status,updated_at,${S.SESI_ITEM_TABLE}(count)`
          + (q ? `&nama_rs=ilike.${encodeURIComponent('*' + q + '*')}` : '') + '&order=updated_at.desc&limit=30');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const rows = await res.json();
        if (ini !== urutan) return;
        const pakai = new Set([String(S.currentSesiId), ...sumber.map((s) => String(s.id))]);
        hasil.replaceChildren(...rows.filter((r) => !pakai.has(String(r.id)) && r[S.SESI_ITEM_TABLE]?.[0]?.count > 0).map((r) =>
          el('button', {
            type: 'button', className: 'gs-opsi',
            onclick: async (e) => {
              const tombol = e.currentTarget;
              tombol.disabled = true;
              try {
                const items = await ambilItem(r.id);
                if (gen !== generasi) return;
                if (!sumber.some((s) => s.id === r.id)) sumber.push({ id: r.id, nama: namaSesi(r), items });
                dlg.close();
                ubah();
              } catch (_) { S.showToast('Isi sesi gagal dimuat, coba lagi', 'error'); tombol.disabled = false; }
            },
          },
          el('strong', { textContent: namaSesi(r) }),
          el('small', { textContent: `${r[S.SESI_ITEM_TABLE][0].count} produk, ${r.status}, diubah ${new Date(r.updated_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}` }))));
        if (!hasil.childElementCount) hasil.textContent = 'Tidak ada sesi lain yang cocok. Konversikan dulu dokumennya di sesi baru, lalu gabungkan di sini.';
      } catch (_) { if (ini === urutan) hasil.textContent = 'Daftar sesi gagal dimuat. Tutup lalu buka lagi.'; }
    }
    let tunda;
    cari.addEventListener('input', () => { clearTimeout(tunda); tunda = setTimeout(muat, 250); });
    document.body.append(dlg);
    dlg.showModal();
    muat();
  }

  // Dipanggil saat Generate / Export. utama = potret Clipboard yang sudah lolos pemeriksaan.
  // Return { items, sumber }, atau null kalau harus batal (fail-closed).
  async function siapkan(utama, label = 'SPH') {
    const gen = generasi;
    try {
      await muat();
      if (!milikSesiIni() || !sumber.length) return { items: utama, sumber: [] };
      const kosong = sumber.find((s) => !s.items.length);
      if (kosong) { S.showToast(`Sesi "${kosong.nama}" sudah kosong atau terhapus. Lepas dulu di tab Buat SPH.`, 'error'); return null; }
      if (!S.modeSwastaOutput) await S.segarkanLinkDariMaster(sumber.flatMap((s) => s.items));
      if (gen !== generasi) return null;
    } catch (_) { S.showToast(`Sesi gabungan gagal dibaca, ${label} tidak dibuat`, 'error'); return null; }
    const { items } = hitung(utama);
    render();
    try { await S.segarkanBrand(items.filter(kenaDikotomi).map((i) => i.kode_produk)); } catch (_) { /* diblokir di bawah */ }
    const a = analisisBrand({ items, brandOf: (k) => S.brandTahu(k) });
    if (!a.ok) { S.showToast(`Brand sebagian produk belum terbaca, ${label} tidak dibuat`, 'error'); return null; }
    if (a.campur && !(await S.showConfirmModal({ title: 'Ada brand lain di gabungan', text: teksPopupCampur(a, { label }), okText: `Lanjut ${label}`, cancelText: 'Batal', danger: true, multiline: true }))) return null;
    return gen === generasi ? { items, sumber: sumber.slice() } : null;
  }

  // Kebutuhan RS gabungan untuk Export Excel. Gagal baca salah satu = throw.
  async function kebutuhan(sumberDipakai) {
    const utama = { items: S.checklistItems, sections: S.checklistSections };
    if (!sumberDipakai.length) return utama;
    const lain = await Promise.all(sumberDipakai.map(async (s) => {
      const { data, error } = await S.rpc('get_permintaan_by_sesi', { p_sesi_id: s.id });
      if (error) throw new Error(`Kebutuhan RS "${s.nama}" gagal dibaca`);
      const items = data?.items || [];
      items.forEach((it) => { it.matched_items = S.normalizeMatchedItems(it); });
      return { items, sections: data?.sections || [] };
    }));
    return gabungKebutuhan([utama, ...lain], aturan);
  }

  return {
    render, siapkan, kebutuhan,
    buka: () => muat().catch(() => S.showToast('Pilihan gabungan gagal dimuat', 'warning')),
    reset() { generasi++; pemilik = null; sumber = []; aturan = {}; document.querySelector('.gs-dialog')?.close(); render(); },
  };
}
