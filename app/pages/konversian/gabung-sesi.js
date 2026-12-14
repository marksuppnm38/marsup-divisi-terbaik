// UI + data "Gabung sesi" di tab Buat SPH. Pilihan hanya hidup di memori tab ini; produk dan qty di sesi asal tidak diubah (hanya link e-Katalog yang bisa disegarkan).
import { gabungItem, ATURAN } from './gabung-sesi-logic.js';
import { analisisBrand, teksPopupCampur, kenaDikotomi } from './brand-guard.js';

export function buatGabungSesi(S, { onUbah }) {
  let sumber = [];       // [{ id, nama, items }]
  let aturan = {};
  let generasi = 0;      // naik saat sesi berganti: hasil fetch lama dibuang

  const host = () => document.getElementById('sph-sumber');
  const el = (tag, props = {}, ...anak) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...anak);
    return n;
  };
  const hargaKey = () => (S.modeSwastaOutput ? 'harga_swasta' : 'harga_ekat');
  const hitung = (utama = S.clipboard) => gabungItem({ utama, sumber, aturan, hargaKey: hargaKey() });
  const namaSesi = (s) => `${s.nama_rs || 'Tanpa nama RS'}${s.nama_sales ? ' · ' + s.nama_sales : ''}`;

  async function ambilItem(id) {
    const res = await S.sesiFetch(`${S.SESI_ITEM_TABLE}?sesi_id=eq.${encodeURIComponent(id)}&select=*&limit=2000`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return (await res.json()).map(S.mapSesiItemRowToClipItem);
  }

  function ubah() { render(); onUbah(); }

  function render() {
    const h = host();
    if (!h) return;
    const { items, duplikat } = hitung();
    const baris = (nama, jumlah, aksi) => el('li', {},
      el('span', { className: 'gs-nama', textContent: nama }),
      el('span', { className: 'gs-jml', textContent: `${jumlah} produk` }), ...(aksi ? [aksi] : []));
    const daftar = el('ul', { className: 'gs-daftar' }, baris('Sesi yang sedang dibuka', S.clipboard.length));
    sumber.forEach((s) => daftar.append(baris(s.nama, s.items.length, el('button', {
      type: 'button', className: 'gs-hapus', textContent: 'Lepas',
      onclick: () => { sumber = sumber.filter((x) => x !== s); ubah(); },
    }))));
    h.replaceChildren(daftar, el('button', { type: 'button', className: 'gs-tambah', textContent: 'Gabung sesi lain', onclick: bukaPemilih }));
    if (sumber.length) h.append(el('p', { className: 'gs-total', textContent: `${items.length} produk akan masuk SPH` }));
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

  // Dipanggil saat Generate. utama = potret Clipboard yang sudah lolos pemeriksaan.
  // Return item gabungan, atau null kalau harus batal (fail-closed).
  async function siapkan(utama) {
    if (!sumber.length) return utama;
    const gen = generasi;
    try {
      const segar = await Promise.all(sumber.map(async (s) => ({ ...s, items: await ambilItem(s.id) })));
      const kosong = segar.find((s) => !s.items.length);
      if (kosong) { S.showToast(`Sesi "${kosong.nama}" sudah kosong atau terhapus. Lepas dulu.`, 'error'); return null; }
      if (!S.modeSwastaOutput) await S.segarkanLinkDariMaster(segar.flatMap((s) => s.items));
      if (gen !== generasi) return null;
      sumber = segar;
    } catch (_) { S.showToast('Sesi gabungan gagal dibaca ulang, SPH tidak dibuat', 'error'); return null; }
    const { items } = hitung(utama);
    render();
    try { await S.segarkanBrand(items.filter(kenaDikotomi).map((i) => i.kode_produk)); } catch (_) { /* diblokir di bawah */ }
    const a = analisisBrand({ items, brandOf: (k) => S.brandTahu(k) });
    if (!a.ok) { S.showToast('Brand sebagian produk belum terbaca, SPH tidak dibuat', 'error'); return null; }
    if (a.campur && !(await S.showConfirmModal({ title: 'Ada brand lain di gabungan', text: teksPopupCampur(a, { label: 'SPH' }), okText: 'Lanjut SPH', cancelText: 'Batal', danger: true, multiline: true }))) return null;
    return gen === generasi ? items : null;
  }

  return {
    render, siapkan,
    idSumber: () => sumber.map((s) => s.id),
    reset() { generasi++; sumber = []; aturan = {}; document.querySelector('.gs-dialog')?.close(); render(); },
  };
}
