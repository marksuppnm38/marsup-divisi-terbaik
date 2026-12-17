// Tab "Family": barang yang sama dari dua pabrik (KLS vs Aesculap), disandingkan. PM yang memutuskan setara atau bukan.
import { showToast } from './ui-utils.js';
import { familyPerBrand } from './model-setara.js';
import { esc, rp, kartu, pasangGambar, panelBanding, tsvBanding, exportExcel } from './family-kartu.js';

const PER = 20;
const CSS = `
#appWrap #viewFamily{overflow-y:auto;padding:16px var(--gutter)}
#viewFamily .fam-item{display:grid;grid-template-columns:96px 1fr;gap:12px;padding:8px;border:1px solid transparent;border-radius:var(--radius-md)}
#viewFamily .fam-item.pilih{border-color:var(--accent);background:var(--accent-soft)}
#viewFamily .fam-img{width:96px;height:96px;display:grid;place-items:center;background:#fff;border:1px solid var(--border);border-radius:var(--radius-md);color:#666;font-size:11px;text-align:center}
#viewFamily .fam-img img{max-width:92px;max-height:92px}
#viewFamily .fam-item p{margin:4px 0;font-size:12.5px;color:var(--text-secondary)}
#viewFamily .fam-aksi{display:flex;gap:6px;margin-top:6px}
#viewFamily .fam-banding{position:sticky;bottom:0;max-height:55vh;overflow:auto;background:var(--surface);border:1px solid var(--accent);border-radius:var(--radius-md);padding:12px}
#viewFamily .fam-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:16px}
#viewFamily input,#viewFamily select,#viewFamily button{font:inherit;font-size:13px;height:34px;padding:0 12px;border:1px solid var(--border-strong);border-radius:var(--radius-md);background:var(--surface);color:var(--text)}
#viewFamily input{min-width:240px}
#viewFamily button{cursor:pointer}
#viewFamily button:disabled{opacity:.4;cursor:default}
#viewFamily button.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent-text)}
#viewFamily .fam-info{color:var(--text-muted);font-size:12.5px;margin-left:auto}
#viewFamily article{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-md);margin-bottom:12px}
#viewFamily header{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid var(--border)}
#viewFamily header b{margin-right:auto}
#viewFamily .fam-duo{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:1px;background:var(--border)}
#viewFamily .fam-sisi{background:var(--surface);padding:12px 14px}
#viewFamily h4{margin:0 0 8px;font-size:13px;color:var(--accent-text)}
#viewFamily .fam-item+.fam-item{margin-top:12px}
#viewFamily small{display:block;color:var(--text-muted);font-family:var(--font-mono);font-size:11.5px}
#viewFamily .fam-harga{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}
#viewFamily footer{padding:8px 14px;border-top:1px solid var(--border);color:var(--text-secondary);font-size:12.5px}`;

export function installFamily(S) {
  const st = { pasangan: [], setara: new Map(), status: new Map(), page: 0, q: '', filter: 'belum', peringkat: 'A', sibuk: false, pilih: [], harga: new Map() };
  const el = () => document.getElementById('viewFamily');

  async function semua(buat) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await buat().range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  }

  async function load() {
    el().innerHTML = '<p>Memuat pasangan KLS dan Aesculap…</p>';
    try {
      const anggota = await semua(() => S.sb.from('produk_model_anggota')
        .select('model_id, produk_id, status, model:model_id!inner(kunci, peringkat, catatan), produk:produk_id(id, kode_produk, kode_asli, brand, nama_produk, spesifikasi, berat_gram, no_akd, grub_set)')
        .like('model.kunci', 'map:%').order('model_id').order('produk_id'));
      st.status = new Map(anggota.map((a) => [a.model.kunci + '#' + a.produk_id, a.status]));
      const { family, setara } = familyPerBrand(anggota);
      st.pasangan = family;
      st.setara = setara;
      st.pasangan.forEach((m) => { m.nama = m.aesculap[0].nama_produk; });
      st.pasangan.sort((x, y) => x.peringkat.localeCompare(y.peringkat) || x.nama.localeCompare(y.nama) || x.brand.localeCompare(y.brand));
      st.pasangan.forEach((m) => {
        m.cari = [...m.kls, ...m.aesculap].map((p) => `${p.kode_produk} ${p.kode_asli} ${p.nama_produk}`).join(' ').toUpperCase();
      });
      render();
    } catch (e) {
      el().innerHTML = `<p>Gagal memuat family: ${esc(e.message)}</p>`;
    }
  }

  // status satu pasangan: 'belum' kalau masih ada anggota yang belum diputuskan
  const statusModel = (m) => {
    const s = [...m.kls, ...m.aesculap].map((p) => st.status.get(m.kunci + '#' + p.id));
    if (s.some((x) => !x || x === 'usulan')) return 'belum';
    return s.every((x) => x === 'setuju') ? 'setuju' : 'tolak';
  };

  async function hargaUntuk(ids) {
    const data = await semua(() => S.sb.from('produk_harga').select('produk_id, harga, tahun, jenis').in('produk_id', ids).order('tahun', { ascending: false }).order('id'));
    const m = new Map();
    data.forEach((h) => {
      const x = m.get(h.produk_id);
      if (!x || (h.tahun === x.tahun && h.jenis === 'EKATALOG')) m.set(h.produk_id, h);
    });
    return m;
  }

  const sisi = (judul, list, harga) => `<div class="fam-sisi"><h4>${judul}</h4>${list.map((p) =>
    kartu(p, harga.get(p.id), st.pilih.some((x) => x.p.id === p.id))).join('')}</div>`;

  // selisih hanya antar brand & tahun yang sama, supaya tidak membandingkan hal yang beda
  function selisih(m, harga) {
    const out = [];
    for (const a of m.kls) for (const b of m.aesculap) {
      const x = harga.get(a.id), y = harga.get(b.id);
      if (!x || !y || a.brand !== b.brand || x.tahun !== y.tahun) continue;
      const d = Math.abs(x.harga - y.harga);
      out.push(d ? `${a.brand} ${x.tahun}: ${x.harga < y.harga ? 'KLS' : 'Aesculap'} lebih murah ${rp(d)}` : `${a.brand} ${x.tahun}: harga sama`);
    }
    return [...new Set(out)];
  }

  // family tiap kode asli di kartu ini, mis. "11-640-12-07: BC064R, BC130R"
  const daftarSetara = (m) => [...new Set([...m.aesculap, ...m.kls].map((p) => String(p.kode_asli).trim().toUpperCase()))]
    .map((k) => `${k}: ${(st.setara.get(k) || []).join(', ')}`);

  const tersaring = () => st.pasangan.filter((m) => (st.filter === 'semua' || statusModel(m) === st.filter) && m.cari.includes(st.q.toUpperCase()) && (st.peringkat === 'semua' || m.peringkat === st.peringkat));

  async function ekspor(tombol) {
    const list = tersaring();
    const ids = list.flatMap((m) => [...m.kls, ...m.aesculap].map((p) => p.id));
    tombol.disabled = true;
    try {
      const harga = new Map();
      for (let i = 0; i < ids.length; i += 150) (await hargaUntuk(ids.slice(i, i + 150))).forEach((v, k) => harga.set(k, v));
      const baris = list.flatMap((m, i) => [['KLS', m.kls], ['Aesculap', m.aesculap]].flatMap(([sumber, ps]) =>
        ps.map((p) => ({ no: i + 1, sumber, p, h: harga.get(p.id), status: statusModel(m), peringkat: m.peringkat, catatan: m.catatan }))));
      await exportExcel(baris, (n, total) => { tombol.textContent = `Menyiapkan ${n}/${total}`; });
    } catch (e) {
      showToast('Export gagal: ' + e.message, 'error');
    }
    render();
  }

  async function render() {
    const list = tersaring();
    const maks = Math.max(0, Math.ceil(list.length / PER) - 1);
    st.page = Math.min(st.page, maks);
    const hal = list.slice(st.page * PER, (st.page + 1) * PER);
    let harga = new Map(), gagal = '';
    try { if (hal.length) harga = await hargaUntuk(hal.flatMap((m) => [...m.kls, ...m.aesculap].map((p) => p.id))); }
    catch (e) { gagal = `<p>Harga gagal dimuat: ${esc(e.message)}</p>`; }
    el().innerHTML = `<style>${CSS}</style>
      <div class="fam-bar">
        <input id="famQ" placeholder="Cari kode atau nama, lalu Enter" value="${esc(st.q)}">
        <select id="famF">${[['belum', 'Belum diputuskan'], ['setuju', 'Setara'], ['tolak', 'Bukan barang sama'], ['semua', 'Semua']]
          .map(([v, l]) => `<option value="${v}"${v === st.filter ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <select id="famP">${[['A', 'A. Item sama'], ['B', 'B. Sangat mirip'], ['C', 'C. Perlu cek'], ['semua', 'Semua peringkat']]
          .map(([v, l]) => `<option value="${v}"${v === st.peringkat ? ' selected' : ''}>${l}</option>`).join('')}</select>
        ${st.peringkat === 'A' && hal.some((m) => statusModel(m) === 'belum') ? '<button data-massal>Setarakan semua di halaman ini</button>' : ''}
        <span class="fam-info">${list.length} pasangan, halaman ${st.page + 1} dari ${maks + 1}</span>
        <button data-nav="-1"${st.page ? '' : ' disabled'} aria-label="Sebelumnya">‹</button>
        <button data-nav="1"${st.page < maks ? '' : ' disabled'} aria-label="Berikutnya">›</button>
        <button data-export${list.length ? '' : ' disabled'}>Export Excel (${list.length} pasangan)</button>
      </div>${gagal}
      ${hal.map((m) => {
        const s = statusModel(m), sel = selisih(m, harga);
        return `<article><header><b>${esc(m.peringkat)}. ${esc(m.nama)} (${esc(m.brand || 'tanpa brand')})<small>${esc(m.catatan)}</small><small>${daftarSetara(m).map(esc).join(' | ')}</small></b>
          <button data-k="${esc(m.id)}" data-s="setuju"${s === 'setuju' ? ' class="on"' : ''}>Setara</button>
          <button data-k="${esc(m.id)}" data-s="tolak"${s === 'tolak' ? ' class="on"' : ''}>Bukan barang sama</button></header>
          <div class="fam-duo">${sisi('KLS', m.kls, harga)}${sisi('Aesculap', m.aesculap, harga)}</div>
          ${sel.length ? `<footer>${sel.map(esc).join('<br>')}</footer>` : ''}</article>`;
      }).join('') || '<p>Tidak ada pasangan untuk filter ini.</p>'}${panelBanding(st.pilih)}`;
    st.harga = harga;
    pasangGambar(el(), hal.flatMap((m) => [...m.kls, ...m.aesculap]));
  }

  async function klik(e) {
    const b = e.target.closest('button');
    if (!b || st.sibuk) return;
    const d = b.dataset;
    if (d.nav) { st.page += Number(d.nav); await render(); el().scrollTop = 0; return; }
    if (d.export !== undefined) return ekspor(b);
    if (d.massal !== undefined) {
      st.sibuk = true; b.disabled = true;
      for (const m of tersaring().slice(st.page * PER, (st.page + 1) * PER).filter((x) => statusModel(x) === 'belum')) {
        const ids = [...m.kls, ...m.aesculap].map((p) => p.id);
        const { error } = await S.sb.rpc('putuskan_model', { p_kunci: m.kunci, p_nama: m.nama, p_ids: ids, p_status: 'setuju' });
        if (error) { showToast('Gagal menyimpan: ' + error.message, 'error'); break; }
        ids.forEach((id) => st.status.set(m.kunci + '#' + id, 'setuju'));
      }
      st.sibuk = false;
      return render();
    }
    if (d.tutup !== undefined) { st.pilih = []; return render(); }
    if (d.salin !== undefined || d.tsv !== undefined) {
      try { await navigator.clipboard.writeText(d.salin ?? tsvBanding(st.pilih)); showToast('Tersalin', 'success'); }
      catch { showToast('Gagal menyalin', 'error'); }
      return;
    }
    if (d.banding) {
      const id = Number(d.banding);
      if (st.pilih.some((x) => x.p.id === id)) st.pilih = st.pilih.filter((x) => x.p.id !== id);
      else {
        const p = st.pasangan.flatMap((x) => [...x.kls, ...x.aesculap]).find((x) => x.id === id);
        st.pilih = [...st.pilih, { p, h: st.harga.get(id) }].slice(-2);
      }
      return render();
    }
    const m = st.pasangan.find((x) => x.id === b.dataset.k);
    const ids = [...m.kls, ...m.aesculap].map((p) => p.id);
    st.sibuk = true; b.disabled = true;
    const { error } = await S.sb.rpc('putuskan_model', { p_kunci: m.kunci, p_nama: m.nama, p_ids: ids, p_status: b.dataset.s });
    st.sibuk = false;
    if (error) showToast('Gagal menyimpan: ' + error.message, 'error');
    else ids.forEach((id) => st.status.set(m.kunci + '#' + id, b.dataset.s));
    render();
  }

  el().addEventListener('click', klik);
  el().addEventListener('change', (e) => {
    if (e.target.id === 'famF') st.filter = e.target.value;
    else if (e.target.id === 'famP') st.peringkat = e.target.value;
    else if (e.target.id === 'famQ') st.q = e.target.value.trim();
    else return;
    st.page = 0;
    render();
  });
  S.loadFamily = load;
}
