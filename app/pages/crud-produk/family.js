// Tab "Family": review model produk setara (produk_model / produk_model_anggota). PM yang menyetujui atau menolak.
import { showToast } from './ui-utils.js';
import { bedaModel } from './model-setara.js';

const PER = 20;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rp = (n) => 'Rp ' + Number(n).toLocaleString('id-ID');

export function installFamily(S) {
  const st = { models: [], page: 0, q: '', filter: 'usulan', sibuk: false };
  const el = () => document.getElementById('viewFamily');

  async function semua(tabel, kolom, urut) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      let q = S.sb.from(tabel).select(kolom);
      urut.forEach((k) => { q = q.order(k); });
      const { data, error } = await q.range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  }

  async function load() {
    el().innerHTML = '<p>Memuat family…</p>';
    try {
      const [models, anggota] = await Promise.all([
        semua('produk_model', 'id, nama_baku', ['nama_baku', 'id']),
        semua('produk_model_anggota', 'model_id, produk_id, status, produk:produk_id(kode_produk, kode_asli, brand, nama_produk, spesifikasi)', ['model_id', 'produk_id']),
      ]);
      const per = new Map(models.map((m) => [m.id, { ...m, anggota: [] }]));
      anggota.forEach((a) => a.produk && per.get(a.model_id)?.anggota.push({ id: a.produk_id, status: a.status, ...a.produk }));
      st.models = [...per.values()].filter((m) => m.anggota.length);
      st.models.forEach((m) => {
        m.beda = bedaModel(m.anggota);
        m.cari = m.anggota.map((p) => `${p.kode_produk} ${p.kode_asli} ${p.nama_produk}`).join(' ').toUpperCase();
      });
      render();
    } catch (e) {
      el().innerHTML = `<p>Gagal memuat family: ${esc(e.message)}</p>`;
    }
  }

  const belum = (m) => m.anggota.some((a) => a.status === 'usulan');
  const terpilih = () => st.models.filter((m) =>
    (st.filter === 'semua' || (belum(m) && (st.filter === 'usulan' || m.beda.length))) && m.cari.includes(st.q.toUpperCase()));

  // harga tahun terbaru per produk (EKATALOG didahulukan), hanya untuk yang tampil
  async function hargaUntuk(ids) {
    const { data, error } = await S.sb.from('produk_harga').select('produk_id, harga, tahun, jenis').in('produk_id', ids).order('tahun', { ascending: false });
    if (error) throw error;
    const m = new Map();
    data.forEach((h) => {
      const x = m.get(h.produk_id);
      if (!x || (h.tahun === x.tahun && h.jenis === 'EKATALOG')) m.set(h.produk_id, h);
    });
    return m;
  }

  async function render() {
    const list = terpilih();
    const maks = Math.max(0, Math.ceil(list.length / PER) - 1);
    st.page = Math.min(st.page, maks);
    const hal = list.slice(st.page * PER, (st.page + 1) * PER);
    let harga = new Map(), gagalHarga = '';
    try { if (hal.length) harga = await hargaUntuk(hal.flatMap((m) => m.anggota.map((a) => a.id))); }
    catch (e) { gagalHarga = 'Harga gagal dimuat: ' + e.message; }
    const bersih = hal.filter((m) => belum(m) && !m.beda.length).length;
    el().innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <input id="famQ" placeholder="Cari kode / nama, Enter" value="${esc(st.q)}">
        <select id="famF">${[['usulan', 'Belum direview'], ['warn', 'Ada peringatan'], ['semua', 'Semua']]
          .map(([v, l]) => `<option value="${v}"${v === st.filter ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <button data-act="massal"${bersih ? '' : ' disabled'}>Setujui ${bersih} model tanpa peringatan di halaman ini</button>
        <button data-act="prev"${st.page ? '' : ' disabled'}>‹</button>
        <span>${st.page + 1}/${maks + 1} · ${list.length} model</span>
        <button data-act="next"${st.page < maks ? '' : ' disabled'}>›</button>
      </div>${esc(gagalHarga)}
      ${hal.map((m) => kartu(m, harga)).join('') || '<p>Tidak ada model untuk filter ini.</p>'}`;
  }

  function kartu(m, harga) {
    const min = Math.min(...m.anggota.filter((a) => a.status !== 'tolak' && harga.has(a.id)).map((a) => harga.get(a.id).harga));
    const baris = m.anggota.map((a) => {
      const h = harga.get(a.id);
      const d = h && h.harga > min ? ` (+${rp(h.harga - min)})` : '';
      return `<tr><td>${esc(a.brand)}</td><td>${esc(a.kode_produk)}<br><small>${esc(a.kode_asli)}</small></td>
        <td>${esc(a.nama_produk)}<br><small>${esc(a.spesifikasi)}</small></td>
        <td>${h ? `${rp(h.harga)} (${h.tahun})${d}` : '—'}</td><td>${a.status}</td>
        <td><button data-act="setuju" data-m="${m.id}" data-p="${a.id}">Setuju</button>
            <button data-act="tolak" data-m="${m.id}" data-p="${a.id}">Tolak</button></td></tr>`;
    }).join('');
    return `<section style="border:1px solid rgba(128,128,128,.35);border-radius:10px;padding:12px;margin-bottom:12px;overflow-x:auto">
      <b>${esc(m.nama_baku)}</b>${m.beda.length ? ` <span style="color:#c2410c">⚠ beda: ${esc(m.beda.join(', '))}</span>` : ''}
      <table style="width:100%;text-align:left;border-spacing:8px 6px">${baris}</table></section>`;
  }

  async function ubah(model, ids, status) {
    const { error } = await S.sb.rpc('set_status_model_anggota', { p_model: model.id, p_ids: ids, p_status: status });
    if (error) throw error;
    model.anggota.forEach((a) => { if (ids.includes(a.id)) a.status = status; });
  }

  async function klik(e) {
    const b = e.target.closest('button[data-act]');
    if (!b || st.sibuk) return;
    const { act, m, p } = b.dataset;
    if (act === 'prev' || act === 'next') { st.page += act === 'next' ? 1 : -1; return render(); }
    st.sibuk = true; b.disabled = true;
    try {
      if (act === 'massal') {
        // yang sudah ditolak tidak ikut disetujui
        for (const x of terpilih().slice(st.page * PER, (st.page + 1) * PER)) {
          if (!belum(x) || x.beda.length) continue;
          await ubah(x, x.anggota.filter((a) => a.status === 'usulan').map((a) => a.id), 'setuju');
        }
      } else {
        await ubah(st.models.find((x) => x.id === Number(m)), [Number(p)], act);
      }
    } catch (err) {
      showToast(err.code === '23505' ? 'Produk ini sudah disetujui di model lain.' : 'Gagal menyimpan: ' + err.message, 'error');
    }
    st.sibuk = false;
    render();
  }

  el().addEventListener('click', klik);
  el().addEventListener('change', (e) => {
    if (e.target.id === 'famF') st.filter = e.target.value;
    else if (e.target.id === 'famQ') st.q = e.target.value.trim();
    else return;
    st.page = 0;
    render();
  });
  S.loadFamily = load;
}
