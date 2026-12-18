// Tab "Family": kode asli KLS & Aesculap yang berpasangan, per brand. PM yang memutuskan setara atau bukan.
// Kartu dan modal Bandingkan memakai modul yang sama dengan Konversian (shared/kartu-produk.js, konversian/set-banding.js).
import { showToast } from './ui-utils.js';
import { familyPerBrand } from './model-setara.js';
import { exportGudang } from './family-gudang.js';
import { kartuProdukHtml, stokBadgeHtml, parseLinkV6 } from '../../../shared/kartu-produk.js';
import { muatCssKartu } from '../konversian/css-kartu.js';
import { installSetBanding } from '../konversian/set-banding.js';

const PER = 10;
const FILTER = [['belum', 'Belum diputuskan'], ['setuju', 'Setara'], ['tolak', 'Bukan barang sama'], ['semua', 'Semua']];
const TINGKAT = [['A', 'A · Item sama'], ['B', 'B · Sangat mirip'], ['C', 'C · Perlu cek'], ['semua', 'Semua']];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const CSS = `
#appWrap #viewFamily{overflow-y:auto;padding:0 var(--gutter) 24px}
#viewFamily .fam-bar{position:sticky;top:0;z-index:5;background:var(--bg,var(--surface));padding:12px 0 10px;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid var(--border)}
#viewFamily .fam-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
#viewFamily .fam-cari{flex:1;min-width:220px;height:42px;padding:0 14px;font:inherit;font-size:14px;border:1px solid var(--border-strong);border-radius:var(--radius-md);background:var(--surface);color:var(--text)}
#viewFamily .fam-cari:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-ring)}
#viewFamily .fam-seg{display:flex;flex-wrap:wrap;gap:2px;padding:2px;border:1px solid var(--border);border-radius:var(--radius-md)}
#viewFamily .fam-seg button,#viewFamily .fam-btn{font:inherit;font-size:12.5px;height:30px;padding:0 10px;border:1px solid transparent;border-radius:var(--radius-sm);background:none;color:var(--text-secondary);cursor:pointer}
#viewFamily .fam-btn{border-color:var(--border-strong);background:var(--surface);color:var(--text)}
#viewFamily button.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent-text)}
#viewFamily button:disabled{opacity:.4;cursor:default}
#viewFamily .fam-info{margin-left:auto;font-size:12.5px;color:var(--text-muted);font-variant-numeric:tabular-nums}
#viewFamily .fam-grup{border:1px solid var(--border);border-radius:var(--radius-md);background:var(--surface);margin-top:14px;overflow:hidden}
#viewFamily .fam-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid var(--border)}
#viewFamily .fam-judul{margin-right:auto;min-width:0}
#viewFamily .fam-judul b{font-size:14px}
#viewFamily .fam-judul small{display:block;font-size:11.5px;color:var(--text-muted)}
#viewFamily .fam-duo{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:12px;padding:12px}
#viewFamily h4{margin:0 0 6px;font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--text-muted)}
#viewFamily h4{margin:0}
#viewFamily .fam-kosong{padding:40px 12px;text-align:center;color:var(--text-muted)}
#viewFamily #app-root.fam-akar{display:block;height:auto !important;min-height:0;overflow:visible}
@media(max-width:640px){#viewFamily .fam-duo{grid-template-columns:minmax(0,1fr)}}`;

export function installFamily(S) {
  const st = { family: [], status: new Map(), produk: new Map(), page: 0, q: '', filter: 'belum', peringkat: 'A', sibuk: false };
  // Semua gaya kartu & modal Bandingkan di style.css Konversian diawali `#app-root` (1800+ aturan), dan modul Bandingkan
  // menempelkan overlay/lightbox ke #app-root. Di Product Manager id itu tidak ada, jadi kartu tampil polos. Maka isi tab ini
  // dibungkus akar bernama sama. Aman: Konversian diparkir sebagai fragmen lepas (keepalive), tidak pernah satu dokumen
  // dengan halaman ini. Akar dipasang SEKALI dan tidak ikut digambar ulang, jadi overlay yang terbuka tidak terhapus render().
  const host = () => document.getElementById('viewFamily');
  host().innerHTML = '<div id="app-root" class="fam-akar"><div id="famMount"></div></div>';
  const mount = host().querySelector('#famMount');
  const el = () => mount;
  const perKode = (kode) => st.produk.get(kode) || null;

  async function semua(buat) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await buat().range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  }
  const potong = (list, n = 150) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

  async function stok(rows) {
    for (const bagian of potong([...new Set(rows.map((r) => r.kode_asli).filter(Boolean))])) {
      const { data, error } = await S.sb.from('v_stok_status').select('kode_asli,qty').in('kode_asli', bagian);
      if (error) return; // tanpa stok, kartu tetap tampil
      const peta = new Map(data.map((x) => [x.kode_asli, x.qty]));
      rows.filter((r) => bagian.includes(r.kode_asli)).forEach((r) => {
        r.stok_qty = peta.get(r.kode_asli) ?? null;
        r.stok_status = r.stok_qty == null ? null : Number(r.stok_qty) >= 1 ? 'READY' : 'INDENT';
      });
    }
  }

  async function harga(rows) {
    for (const bagian of potong(rows.map((r) => r.id))) {
      const data = await semua(() => S.sb.from('produk_harga').select('produk_id, harga, tahun, jenis').in('produk_id', bagian).eq('jenis', 'EKATALOG').order('tahun', { ascending: false }).order('id'));
      const peta = new Map();
      data.forEach((h) => { if (!peta.has(h.produk_id)) peta.set(h.produk_id, h); });
      rows.filter((r) => bagian.includes(r.id)).forEach((r) => { r.harga_ekat = peta.get(r.id)?.harga ?? null; r.tahun_harga = peta.get(r.id)?.tahun ?? null; });
    }
  }

  // ── adaptor untuk modul Konversian ──
  const K = {
    modeSwasta: false, pagu: null, cmpPin: null, clipboard: [], lastResults: [], verified: new Set(),
    escapeHtmlAttr: esc, showToast, parseLinkV6,
    rupiah: (n) => 'Rp ' + Number(n).toLocaleString('id-ID'),
    isVerified: (r) => K.verified.has(r.kode_produk),
    isProdukFirm: (r) => parseLinkV6(r && r.link_v6).state !== 'catatan',
    qtyButuh: () => 1,
    stokStatusUntukQty: (r) => r.stok_status || null,
    stokBadgeHtml: (r, isSet) => stokBadgeHtml(K, r, isSet),
    cachedSetItemCount: () => null,
    enrichResultsWithStok: stok,
    getProduk: perKode,
    getSetItems: async () => { throw new Error('Bandingkan isi SET lewat menu Konversian'); },
    muatProduk: async () => {},
    rpc: (fn, params) => S.sb.rpc(fn, params),
    // set-banding hanya memakai fetch ini untuk satu query produk (spesifikasi & berat)
    sesiFetch: async (path) => {
      const q = new URLSearchParams(path.split('?')[1]);
      const { data, error } = await S.sb.from('produk').select(q.get('select')).eq('kode_produk', q.get('kode_produk').slice(3)).limit(1);
      return { ok: !error, json: async () => data };
    },
    findProdukByKodeExact: async (kode) => {
      if (perKode(kode)) return { produk: perKode(kode) };
      const { data } = await S.sb.rpc('search_produk_dengan_harga', { q: kode, p_tipe: null, only_akd: false, only_kfa: false });
      return { produk: (data || []).find((r) => r.kode_produk === kode) || null };
    },
    thumbKeyForItem: (it) => ((it.kode_asli || '').trim() || it.kode_produk) + '.png',
    resolveThumbUrls: (items) => window.PNM_getSignedUrls('thumbnails', items.map(K.thumbKeyForItem)),
    renderResults: () => render(),
  };
  installSetBanding(K);

  async function load() {
    el().innerHTML = `<style>${CSS}</style><div class="fam-kosong">Memuat family…</div>`;
    try {
      const [anggota, verified] = await Promise.all([
        semua(() => S.sb.from('produk_model_anggota')
          .select('model_id, produk_id, status, model:model_id!inner(kunci, peringkat, catatan), produk:produk_id(id, kode_produk, kode_asli, brand, tipe, nama_produk, spesifikasi, berat_gram, no_akd, link_v6, status_inaproc)')
          .like('model.kunci', 'map:%').order('model_id').order('produk_id')),
        S.sb.rpc('get_verified_kode_produk'),
        muatCssKartu(),
      ]);
      K.verified = new Set(verified.data || []);
      st.status = new Map(anggota.map((a) => [a.model.kunci + '#' + a.produk_id, a.status]));
      st.family = familyPerBrand(anggota);
      st.produk = new Map();
      st.family.forEach((f) => {
        // satu objek per produk supaya harga & stok terisi di semua family yang memuatnya
        for (const sisi of ['kls', 'aesculap']) f[sisi] = f[sisi].map((p) => st.produk.get(p.kode_produk) || (st.produk.set(p.kode_produk, p), p));
        f.nama = (f.aesculap[0] || f.kls[0]).nama_produk;
        f.cari = [...f.kls, ...f.aesculap].map((p) => `${p.kode_produk} ${p.kode_asli} ${p.nama_produk}`).join(' ').toUpperCase();
      });
      st.family.sort((x, y) => x.peringkat.localeCompare(y.peringkat) || x.nama.localeCompare(y.nama) || x.brand.localeCompare(y.brand));
      render();
    } catch (e) {
      el().innerHTML = `<style>${CSS}</style><div class="fam-kosong">Gagal memuat family: ${esc(e.message)}</div>`;
    }
  }

  const statusFamily = (f) => {
    const s = f.anggota.map(([kunci, id]) => st.status.get(kunci + '#' + id));
    if (s.some((x) => !x || x === 'usulan')) return 'belum';
    return s.every((x) => x === 'setuju') ? 'setuju' : 'tolak';
  };
  const cocok = (f, filter = st.filter) => (filter === 'semua' || statusFamily(f) === filter)
    && (st.peringkat === 'semua' || f.peringkat === st.peringkat) && f.cari.includes(st.q.toUpperCase());
  const tersaring = () => st.family.filter((f) => cocok(f));
  const halaman = () => tersaring().slice(st.page * PER, (st.page + 1) * PER);

  // satu family mencakup beberapa model 'map:', jadi keputusan disimpan ke tiap model
  async function putuskan(f, status) {
    for (const kunci of new Set(f.anggota.map((a) => a[0]))) {
      const ids = f.anggota.filter((a) => a[0] === kunci).map((a) => a[1]);
      const { error } = await S.sb.rpc('putuskan_model', { p_kunci: kunci, p_nama: f.nama, p_ids: ids, p_status: status });
      if (error) { showToast('Gagal menyimpan: ' + error.message, 'error'); return false; }
      ids.forEach((id) => st.status.set(kunci + '#' + id, status));
    }
    return true;
  }

  const kartu = (p) => kartuProdukHtml(K, p, {
    lampiran: false,
    ctaHtml: `<button type="button" class="btn-clip-toggle" data-copy="${esc(p.kode_produk)}" data-copy-label="Kode"><i class="ti ti-copy"></i><span>Salin kode</span></button>`,
  });
  const sisi = (judul, list) => `<div class="rhasil"><h4>${judul} · ${list.length}</h4>${list.map(kartu).join('') || '<div class="fam-kosong">Tidak ada</div>'}</div>`;
  const seg = (nama, pilihan, aktif, hitung) => `<div class="fam-seg">${pilihan.map(([v, l]) =>
    `<button type="button" data-${nama}="${v}"${v === aktif ? ' class="on"' : ''}>${l}${hitung ? ` (${hitung(v)})` : ''}</button>`).join('')}</div>`;

  function render() {
    const list = tersaring();
    const maks = Math.max(0, Math.ceil(list.length / PER) - 1);
    st.page = Math.min(st.page, maks);
    const hal = halaman();
    const gulir = host().scrollTop;
    el().innerHTML = `<style>${CSS}</style>
      <div class="fam-bar">
        <div class="fam-row"><input class="fam-cari" id="famQ" type="search" placeholder="Cari kode produk, kode asli, atau nama…" value="${esc(st.q)}">
          <button type="button" class="fam-btn" data-export${list.length ? '' : ' disabled'}><i class="ti ti-table-export"></i> Export (${list.length})</button></div>
        <div class="fam-row">${seg('filter', FILTER, st.filter, (v) => st.family.filter((f) => cocok(f, v)).length)}${seg('tingkat', TINGKAT, st.peringkat)}
          ${st.peringkat === 'A' && hal.some((f) => statusFamily(f) === 'belum') ? '<button type="button" class="fam-btn" data-massal>Setarakan semua di halaman ini</button>' : ''}
          <span class="fam-info">${list.length} family · ${st.page + 1}/${maks + 1}</span>
          <button type="button" class="fam-btn" data-nav="-1"${st.page ? '' : ' disabled'} aria-label="Sebelumnya">‹</button>
          <button type="button" class="fam-btn" data-nav="1"${st.page < maks ? '' : ' disabled'} aria-label="Berikutnya">›</button></div>
      </div>
      <div class="fam-list">${hal.map((f) => {
        const s = statusFamily(f);
        return `<section class="fam-grup"><header class="fam-head">
          <div class="fam-judul"><b>${esc(f.nama)} (${esc(f.brand || 'tanpa brand')})</b><small>Peringkat ${esc(f.peringkat)} · Family: ${f.kode.map(esc).join(', ')}</small><small>${esc(f.catatan)}</small></div>
          <button type="button" class="fam-btn${s === 'setuju' ? ' on' : ''}" data-k="${esc(f.id)}" data-s="setuju">Setara</button>
          <button type="button" class="fam-btn${s === 'tolak' ? ' on' : ''}" data-k="${esc(f.id)}" data-s="tolak">Bukan barang sama</button></header>
          <div class="fam-duo">${sisi('KLS', f.kls)}${sisi('Aesculap', f.aesculap)}</div></section>`;
      }).join('') || '<div class="fam-kosong">Tidak ada family untuk filter ini.</div>'}</div>`;
    host().scrollTop = gulir;
  }

  // harga & stok diambil per halaman, lalu kartu digambar ulang
  async function lengkapi() {
    render();
    const rows = halaman().flatMap((f) => [...f.kls, ...f.aesculap]).filter((p) => p.harga_ekat === undefined);
    if (!rows.length) return;
    try { await Promise.all([harga(rows), stok(rows)]); } catch (e) { showToast('Harga/stok gagal dimuat: ' + e.message, 'error'); }
    render();
  }

  async function ekspor(tombol) {
    const list = tersaring();
    tombol.disabled = true;
    try {
      await stok([...new Set(list.flatMap((f) => [...f.kls, ...f.aesculap]))]);
      await exportGudang(list.map((f) => ({ nama: f.nama, brand: f.brand, status: statusFamily(f), produk: [...f.aesculap, ...f.kls] })),
        (n, total) => { tombol.textContent = `Menyiapkan ${n}/${total}`; });
    } catch (e) {
      showToast('Export gagal: ' + e.message, 'error');
    }
    render();
  }

  async function lihatGambar(p) {
    const lb = document.createElement('div');
    lb.className = 'cmp-lb on';
    lb.tabIndex = -1;
    try {
      const url = await window.PNM_getSignedUrl('thumbnails', K.thumbKeyForItem(p));
      lb.innerHTML = `<figure class="cmp-lb-fig"><div class="cmp-lb-img"><img src="${esc(url)}" alt="${esc(p.nama_produk)}"></div><figcaption>${esc(p.nama_produk)}<span class="cmp-lb-kode">${esc(p.kode_produk)}</span></figcaption></figure>`;
    } catch { showToast('Belum ada gambar', 'error'); return; }
    lb.addEventListener('click', () => lb.remove());
    lb.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); lb.remove(); } });
    (document.getElementById('app-root') || document.body).appendChild(lb);
    lb.focus();
  }

  async function salin(teks, label) {
    try { await navigator.clipboard.writeText(teks); showToast(label + ' tersalin', 'success'); }
    catch { showToast('Gagal menyalin', 'error'); }
  }

  async function klik(e) {
    const salinan = e.target.closest('[data-copy]');
    if (salinan) return salin(salinan.dataset.copy, salinan.dataset.copyLabel || 'Teks');
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset, p = d.kode ? perKode(d.kode) : null;
    if (b.classList.contains('btn-banding')) return K.klikBanding(d.kode);
    if (b.classList.contains('btn-lihat-gambar')) return lihatGambar(p);
    if (b.classList.contains('btn-copy-produk')) return salin(`${p.nama_produk}\n${p.kode_produk}${p.harga_ekat ? '\n' + K.rupiah(p.harga_ekat) : ''}`, 'Info produk');
    if (b.classList.contains('btn-edit-produk')) return S.openEdit(p.id);
    if (st.sibuk) return;
    if (d.filter) { st.filter = d.filter; st.page = 0; return lengkapi(); }
    if (d.tingkat) { st.peringkat = d.tingkat; st.page = 0; return lengkapi(); }
    if (d.nav) { st.page += Number(d.nav); await lengkapi(); host().scrollTop = 0; return; }
    if (d.export !== undefined) return ekspor(b);
    const target = d.massal !== undefined ? halaman().filter((f) => statusFamily(f) === 'belum') : d.k ? [st.family.find((f) => f.id === d.k)] : [];
    if (!target.length) return;
    st.sibuk = true; b.disabled = true;
    for (const f of target) if (!await putuskan(f, d.s || 'setuju')) break;
    st.sibuk = false;
    lengkapi();
  }

  el().addEventListener('click', klik);
  el().addEventListener('change', (e) => {
    if (e.target.id !== 'famQ') return;
    st.q = e.target.value.trim();
    st.page = 0;
    lengkapi();
  });
  S.loadFamily = async () => { await load(); lengkapi(); };
}
