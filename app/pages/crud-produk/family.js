// Tab "Family": kode asli KLS & Aesculap yang berpasangan, per brand. PM yang memutuskan setara atau bukan.
// Kartu dan modal Bandingkan memakai modul yang sama dengan Konversian (shared/kartu-produk.js, konversian/set-banding.js).
import { showToast, crudConfirm } from './ui-utils.js';
import { exportGudang } from './family-gudang.js';
import { familyPerKode, statusFamily as statusPura, progres as hitungProgres, potret, kumpulanKata, barisSisi, kartuReviewHtml } from './family-review.js';
import { stokBadgeHtml, parseLinkV6 } from '../../../shared/kartu-produk.js';
import { cocokkan } from './pencocok.js';
import { muatCssKartu } from '../konversian/css-kartu.js';
import { installSetBanding } from '../konversian/set-banding.js';

const TAMPIL_AWAL = 12; // family yang digambar pertama kali; sisanya menyusul saat scroll (antrean review, bukan katalog berhalaman)
const UNDO_MS = 8000;
const FILTER = [['belum', 'Belum diputuskan'], ['setuju', 'Setara'], ['tolak', 'Bukan barang sama'], ['semua', 'Semua']];
const TINGKAT = [['A', 'A · Item sama'], ['B', 'B · Sangat mirip'], ['C', 'C · Perlu cek'], ['semua', 'Semua']];
const TIP_TINGKAT = {
  A: 'Item sama: hampir pasti barang yang sama, cukup dicek sekilas.',
  B: 'Sangat mirip: ada selisih kecil. Baca spesifikasi dan catatannya sebelum memutuskan.',
  C: 'Perlu cek: kemiripan lemah. Bandingkan detailnya dengan teliti.',
  semua: 'Tampilkan semua peringkat.',
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const CSS = `
#appWrap #viewFamily{overflow-y:auto;padding:0 var(--gutter) 24px}
#viewFamily .fam-bar{position:sticky;top:0;z-index:5;background:var(--bg,var(--surface));padding:12px 0 10px;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid var(--border)}
#viewFamily .fam-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
#viewFamily .fam-cari{flex:1;min-width:220px;height:42px;padding:0 14px;font:inherit;font-size:14px;border:1px solid var(--border-strong);border-radius:var(--radius-md);background:var(--surface);color:var(--text)}
#viewFamily .fam-cari:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-ring)}
#viewFamily .fam-seg{display:flex;flex-wrap:wrap;gap:2px;padding:2px;border:1px solid var(--border);border-radius:var(--radius-md)}
#viewFamily .fam-seg button,#viewFamily .fam-btn{font:inherit;font-size:12.5px;height:30px;padding:0 10px;border:1px solid transparent;border-radius:var(--radius-sm);background:none;color:var(--text-secondary);cursor:pointer}
#viewFamily .fam-btn{border-color:var(--border-strong);background:var(--surface);color:var(--text);display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
#viewFamily button.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent-text)}
#viewFamily .fam-btn.is-setuju.on{background:var(--success-bg,#e6f6ec);border-color:var(--success-text,#1b7f4b);color:var(--success-text,#1b7f4b)}
#viewFamily .fam-btn.is-tolak.on{background:var(--danger-bg);border-color:var(--danger);color:var(--danger)}
#viewFamily button:disabled{opacity:.4;cursor:default}
#viewFamily .fam-info{margin-left:auto;font-size:12.5px;color:var(--text-muted);font-variant-numeric:tabular-nums}
#viewFamily .fam-prog{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--text-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
#viewFamily .fam-prog b{color:var(--text)}
#viewFamily .fam-prog .bar{width:96px;height:6px;border-radius:3px;background:var(--border);overflow:hidden}
#viewFamily .fam-prog .bar i{display:block;height:100%;background:var(--success-text,#1b7f4b)}
#viewFamily .fam-gambar{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--text-secondary);white-space:nowrap}
#viewFamily .fam-more{position:relative}
#viewFamily .fam-more summary{list-style:none;cursor:pointer;height:30px;width:30px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--surface);color:var(--text-secondary)}
#viewFamily .fam-more summary::-webkit-details-marker{display:none}
#viewFamily .fam-menu{position:absolute;right:0;top:34px;z-index:8;min-width:280px;padding:6px;border:1px solid var(--border-strong);border-radius:var(--radius-md);background:var(--surface);box-shadow:0 8px 24px rgba(0,0,0,.14);display:flex;flex-direction:column;gap:2px}
#viewFamily .fam-menu button{text-align:left;height:auto;min-height:32px;padding:6px 10px;white-space:normal}
#viewFamily .fam-menu .fam-gambar{padding:6px 10px}
#viewFamily .fam-grup{--fam-aksen:transparent;border:1px solid var(--border);border-left:4px solid var(--fam-aksen);border-radius:var(--radius-md);background:var(--surface);margin-top:14px;overflow:clip;scroll-margin-top:calc(var(--fam-bar-h,0px) + 8px)}
#viewFamily .fam-grup.st-setuju{--fam-aksen:var(--success-text,#1b7f4b)}
#viewFamily .fam-grup.st-tolak{--fam-aksen:var(--danger)}
#viewFamily .fam-grup.is-fokus{box-shadow:0 0 0 2px var(--accent-ring,rgba(37,99,235,.25));border-color:var(--accent)}
#viewFamily .fam-head{position:sticky;top:var(--fam-bar-h,0px);z-index:3;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 14px;background:var(--surface);border-bottom:1px solid var(--border)}
#viewFamily .fam-lipat{width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;border:0;background:none;color:var(--text-muted);cursor:pointer;border-radius:var(--radius-sm)}
#viewFamily .fam-lipat i{transition:transform .12s}
#viewFamily .fam-grup:not(.lipat) .fam-lipat i{transform:rotate(90deg)}
#viewFamily .fam-judul{margin-right:auto;min-width:0}
#viewFamily .fam-judul b{font-size:14px}
#viewFamily .fam-judul small{display:block;font-size:11.5px;color:var(--text-muted)}
#viewFamily .fam-tanda{font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px}
#viewFamily .fam-tanda.is-setuju{color:var(--success-text,#1b7f4b);background:var(--success-bg,#e6f6ec)}
#viewFamily .fam-tanda.is-tolak{color:var(--danger);background:var(--danger-bg)}
#viewFamily .fam-catatan{display:flex;gap:8px;align-items:flex-start;padding:8px 14px;font-size:13px;line-height:1.4;color:var(--warning,#b45309);background:var(--warning-bg,#fffbeb);border-bottom:1px solid var(--warning-border,#fcd34d)}
#viewFamily .fam-catatan i{margin-top:2px;flex:none}
#viewFamily .fam-grup.lipat .fam-catatan,#viewFamily .fam-grup.lipat .fam-duo{display:none}
#viewFamily .fam-grup.lipat .fam-head{border-bottom:0}
#viewFamily .fam-duo{padding:10px 12px 12px;display:flex;flex-direction:column;gap:8px}
#viewFamily .fam-label,#viewFamily .fam-baris{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
#viewFamily .fam-label span{font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--text-muted);font-weight:600}
#viewFamily .fam-sisi{display:flex;min-width:0}
#viewFamily .fam-sisi>*{flex:1;min-width:0}
#viewFamily .fam-kosong-kartu{display:flex;align-items:center;justify-content:center;border:1px dashed var(--border);border-radius:var(--radius-md);color:var(--text-muted);font-size:12px}
#viewFamily .fc{display:flex;flex-direction:column;gap:5px;padding:9px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface)}
#viewFamily .fc-top{display:flex;align-items:flex-start;gap:8px}
#viewFamily .fc-nama{flex:1;min-width:0;font-size:13.5px;font-weight:600;line-height:1.35;cursor:copy;overflow-wrap:anywhere}
#viewFamily .fc-tools{display:flex;gap:0;margin:-3px -4px 0 0;opacity:0;transition:opacity .12s}
#viewFamily .fc:hover .fc-tools,#viewFamily .fc:focus-within .fc-tools{opacity:1}
@media(hover:none){#viewFamily .fc-tools{opacity:1}}
#viewFamily .fc-tool{height:22px;min-width:24px;padding:0 4px;border:0;border-radius:var(--radius-sm);background:none;color:var(--text-muted);cursor:pointer}
#viewFamily .fc-tool:hover{background:var(--surface-3,var(--border));color:var(--text)}
#viewFamily .fc-kode{display:flex;flex-wrap:wrap;align-items:center;gap:2px 12px}
#viewFamily .cp{position:relative;display:inline-flex;align-items:center;gap:4px;padding:1px 5px;margin:0 -5px;border:0;border-radius:4px;background:none;font-family:var(--font-mono,ui-monospace,monospace);color:var(--text-secondary);cursor:copy}
#viewFamily .cp i{font-size:12px;opacity:0;transition:opacity .12s}
#viewFamily .cp:hover,#viewFamily .cp:focus-visible{background:var(--surface-3,var(--border));outline:none}
#viewFamily .cp:hover i,#viewFamily .cp:focus-visible i{opacity:.7}
#viewFamily .fc-asli{font-size:13.5px;font-weight:700;color:var(--text)}
#viewFamily .fc-kp,#viewFamily .fc-akd{font-size:11.5px}
#viewFamily .cp.ok .cp-t,#viewFamily .cp.ok i{visibility:hidden}
#viewFamily .cp.ok::after{content:"Tersalin \\2713";position:absolute;left:5px;font-family:var(--font-body,inherit);font-size:12px;font-weight:600;color:var(--success-text,#1b7f4b)}
#viewFamily .fc-spek{margin:0;font-size:12.5px;line-height:1.45;color:var(--text);overflow-wrap:anywhere}
#viewFamily .fc-nol{color:var(--text-muted);font-style:italic}
#viewFamily .fc-berat{color:var(--text-secondary);white-space:nowrap}
#viewFamily mark.df{background:var(--warning-bg,#fff0c2);color:inherit;border-radius:3px;padding:0 2px;box-shadow:inset 0 -2px 0 var(--warning-border,#fcd34d)}
#viewFamily .fc-varian{font-size:11.5px;color:var(--text-muted)}
#viewFamily .fc-meta{display:flex;flex-wrap:wrap;gap:0 10px;margin-top:auto;font-size:11.5px;color:var(--text-muted);font-variant-numeric:tabular-nums}
#viewFamily .fc-meta>*+*::before{content:"·";margin-right:10px}
#viewFamily .fc-stok.is-ada{color:var(--success-text,#1b7f4b)}
#viewFamily .fc-stok.is-habis{color:var(--danger)}
#viewFamily .fam-lagi{padding:20px 12px;text-align:center;font-size:12.5px;color:var(--text-muted)}
#viewFamily .fam-undo{position:sticky;bottom:14px;z-index:6;margin:14px auto 0;width:max-content;max-width:100%;display:flex;align-items:center;gap:12px;padding:8px 8px 8px 16px;border-radius:999px;background:var(--text,#111);color:var(--surface,#fff);font-size:13px;box-shadow:0 6px 20px rgba(0,0,0,.25)}
#viewFamily .fam-undo button{font:inherit;font-weight:700;height:28px;padding:0 12px;border:0;border-radius:999px;background:var(--surface,#fff);color:var(--text,#111);cursor:pointer}
#viewFamily .fam-kosong{padding:40px 12px;text-align:center;color:var(--text-muted)}
#viewFamily #app-root.fam-akar{display:block;height:auto !important;min-height:0;overflow:visible}
@media(max-width:640px){#viewFamily .fam-label{display:none}#viewFamily .fam-baris{grid-template-columns:minmax(0,1fr)}#viewFamily .fam-prog .bar{display:none}}`;

export function installFamily(S) {
  const st = {
    family: [], status: new Map(), produk: new Map(), q: '', filter: 'belum', peringkat: 'A', sibuk: false,
    tampil: TAMPIL_AWAL,
    fokus: null,          // id family yang sedang direview (sasaran pintasan S / B)
    baru: new Set(),      // family yang baru diputuskan di sesi ini: tetap tampil (mengerut) walau tak lagi cocok filter, supaya daftar tidak melompat
    lipat: new Set(),     // family yang mengerut
    undo: null, undoTimer: null, gambar: false, memuat: false,
  };
  let pengamat = null;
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
      const [pasangan, verified] = await Promise.all([
        semua(() => S.sb.from('kode_setara').select('kode_kls, kode_aesculap, status, peringkat, catatan').order('kode_kls').order('kode_aesculap')),
        S.sb.rpc('get_verified_kode_produk'),
        muatCssKartu(),
      ]);
      const [produk, master] = await Promise.all([
        semua(() => S.sb.rpc('produk_family').select('id, kode_produk, kode_asli, brand, tipe, nama_produk, spesifikasi, berat_gram, no_akd, link_v6, status_inaproc').order('id')),
        semua(() => S.sb.rpc('master_family').select('id, kode_asli, deskripsi_vendor').order('id')),
      ]);
      K.verified = new Set(verified.data || []);
      st.tampil = TAMPIL_AWAL; st.baru.clear(); st.lipat.clear(); st.fokus = null; // masuk tab lagi = antrean baru
      st.status = new Map(pasangan.map((r) => [r.kode_kls + '#' + r.kode_aesculap, r.status]));
      st.family = familyPerKode(pasangan, produk, master);
      st.produk = new Map();
      st.family.forEach((f) => {
        const barang = [...f.kls, ...f.aesculap];
        barang.forEach((b) => b.varian.forEach((p) => st.produk.set(p.kode_produk, p)));
        barang.forEach((b) => st.produk.set(b.kode_produk, b));
        f.nama = (f.aesculap[0] || f.kls[0]).nama_produk;
        f.cari = barang.flatMap((b) => [b.nama_produk, b.kode_asli, ...b.varian.map((p) => p.kode_produk)]).join(' ').toUpperCase();
      });
      st.family.sort((x, y) => x.peringkat.localeCompare(y.peringkat) || x.nama.localeCompare(y.nama) || x.brand.localeCompare(y.brand));
      render();
      return true;
    } catch (e) {
      el().innerHTML = `<style>${CSS}</style><div class="fam-kosong">Gagal memuat family: ${esc(e.message)}</div>`;
    }
  }

  const statusFamily = (f) => statusPura(f, st.status);
  const cocokLain = (f) => (st.peringkat === 'semua' || f.peringkat === st.peringkat) && f.cari.includes(st.q.toUpperCase());
  const cocok = (f, filter = st.filter) => (filter === 'semua' || statusFamily(f) === filter) && cocokLain(f);
  const tersaring = () => st.family.filter((f) => cocok(f) || (st.baru.has(f.id) && cocokLain(f)));
  const tampilkan = () => tersaring().slice(0, st.tampil);
  const cariFamily = (id) => st.family.find((f) => f.id === id);

  // satu family mencakup beberapa model 'map:', jadi keputusan disimpan ke tiap model
  async function tulis(f, status, daftar) {
    const baris = daftar.map((d) => ({ kunci: d.kunci, ids: d.ids, status: d.status ?? status }));
    const { error } = await S.sb.rpc('putuskan_kode', { p_baris: baris });
    if (error) { showToast('Gagal menyimpan: ' + error.message, 'error'); return false; }
    baris.forEach((d) => d.ids.forEach((id) => st.status.set(d.kunci + '#' + id, d.status)));
    return true;
  }
  const putuskan = (f, status) => {
    const perKunci = new Map();
    for (const [kunci, id] of f.anggota) (perKunci.get(kunci) || perKunci.set(kunci, []).get(kunci)).push(id);
    return tulis(f, status, [...perKunci].map(([kunci, ids]) => ({ kunci, ids })));
  };

  const kataSisi = (list) => ({
    kata: kumpulanKata(list.map((p) => p.spesifikasi)),
    berat: new Set(list.map((p) => p.berat_gram).filter((v) => v != null && v !== '').map(Number)),
  });
  const kartu = (p, lawan) => kartuReviewHtml(K, p, lawan);
  const seg = (nama, pilihan, aktif, hitung, tip) => `<div class="fam-seg">${pilihan.map(([v, l]) =>
    `<button type="button" data-${nama}="${v}"${v === aktif ? ' class="on"' : ''}${tip && tip[v] ? ` title="${esc(tip[v])}"` : ''}>${l}${hitung ? ` (${hitung(v)})` : ''}</button>`).join('')}</div>`;

  function grupHtml(f) {
    const s = statusFamily(f);
    const lipat = st.lipat.has(f.id);
    const lawanKls = kataSisi(f.aesculap), lawanAes = kataSisi(f.kls); // sorot kata/angka yang TIDAK ada di sisi seberang
    const baris = barisSisi(f.kls, f.aesculap).map(([a, b]) => `<div class="fam-baris">
      <div class="fam-sisi">${a ? kartu(a, lawanKls) : '<div class="fam-kosong-kartu">—</div>'}</div>
      <div class="fam-sisi">${b ? kartu(b, lawanAes) : '<div class="fam-kosong-kartu">—</div>'}</div></div>`).join('');
    return `<section class="fam-grup${s !== 'belum' ? ' st-' + s : ''}${lipat ? ' lipat' : ''}${st.fokus === f.id ? ' is-fokus' : ''}" data-f="${esc(f.id)}">
      <header class="fam-head">
        <button type="button" class="fam-lipat" data-lipat="${esc(f.id)}" aria-expanded="${!lipat}" aria-label="${lipat ? 'Buka' : 'Ciutkan'} family"><i class="ti ti-chevron-right"></i></button>
        <div class="fam-judul"><b>${esc(f.nama)}</b><small>Peringkat ${esc(f.peringkat)}</small></div>
        ${s !== 'belum' ? `<span class="fam-tanda is-${s}">${s === 'setuju' ? 'Setara' : 'Bukan barang sama'}</span>` : ''}
        <button type="button" class="fam-btn" data-banding="${esc(f.id)}" title="Bandingkan sisi KLS dan Aesculap"><i class="ti ti-columns-2"></i> Bandingkan</button>
        <button type="button" class="fam-btn is-setuju${s === 'setuju' ? ' on' : ''}" data-k="${esc(f.id)}" data-s="setuju">Setara</button>
        <button type="button" class="fam-btn is-tolak${s === 'tolak' ? ' on' : ''}" data-k="${esc(f.id)}" data-s="tolak">Bukan barang sama</button>
      </header>
      ${f.catatan ? `<div class="fam-catatan"><i class="ti ti-alert-triangle"></i><span>${esc(f.catatan)}</span></div>` : ''}
      <div class="fam-duo"><div class="fam-label"><span>KLS · ${f.kls.length}</span><span>Aesculap · ${f.aesculap.length}</span></div>${baris}</div>
    </section>`;
  }

  const putusSemua = () => st.family.filter((f) => statusFamily(f) !== 'belum');

  function render() {
    const list = tersaring();
    const hal = list.slice(0, st.tampil);
    if (!hal.some((f) => f.id === st.fokus)) st.fokus = (hal.find((f) => statusFamily(f) === 'belum') || hal[0] || {}).id || null;
    const gulir = host().scrollTop;
    const { total, putus } = hitungProgres(st.family, st.status);
    const persen = total ? Math.round((putus / total) * 100) : 0;
    const ekspSetara = putusSemua().filter((f) => statusFamily(f) === 'setuju').length;
    const ekspTolak = putusSemua().length - ekspSetara;
    const belumTampil = hal.filter((f) => statusFamily(f) === 'belum');
    const massalBisa = st.peringkat === 'A' && belumTampil.length > 0;
    el().innerHTML = `<style>${CSS}</style>
      <div class="fam-bar">
        <div class="fam-row"><input class="fam-cari" id="famQ" type="search" placeholder="Cari kode produk, kode asli, atau nama…" value="${esc(st.q)}">
          <div class="fam-prog" title="Family yang sudah diputuskan Setara atau Bukan barang sama"><span><b>${putus}</b> / ${total}</span><span class="bar"><i style="width:${persen}%"></i></span></div>
          <button type="button" class="fam-btn" data-export${ekspSetara + ekspTolak ? '' : ' disabled'} title="Yang sudah diputuskan: ${ekspSetara} setara, ${ekspTolak} bukan barang sama"><i class="ti ti-table-export"></i> Export gudang</button>
          <details class="fam-more"><summary aria-label="Aksi lainnya" title="Aksi lainnya"><i class="ti ti-dots"></i></summary>
            <div class="fam-menu">
              <label class="fam-gambar"><input type="checkbox" id="famGambar"${st.gambar ? ' checked' : ''}> Sertakan gambar di Excel</label>
              <button type="button" class="fam-btn" data-cocok>Cari pasangan dari master</button>
              <button type="button" class="fam-btn" data-massal${massalBisa ? '' : ' disabled'} title="${st.peringkat === 'A' ? '' : 'Hanya tersedia di peringkat A'}">Setarakan semua yang tampil${massalBisa ? ` (${belumTampil.length})` : ''}</button>
            </div></details></div>
        <div class="fam-row">${seg('filter', FILTER, st.filter, (v) => st.family.filter((f) => cocok(f, v)).length)}${seg('tingkat', TINGKAT, st.peringkat, null, TIP_TINGKAT)}
          <span class="fam-info">${list.length} family</span></div>
      </div>
      <div class="fam-list">${hal.map(grupHtml).join('') || '<div class="fam-kosong">Tidak ada family untuk filter ini.</div>'}</div>
      ${list.length > hal.length ? `<div class="fam-lagi" id="famLagi">${list.length - hal.length} family lagi · <button type="button" class="fam-btn" data-lagi>Tampilkan lebih banyak</button></div>` : ''}
      ${st.undo ? undoHtml() : ''}`;
    host().scrollTop = gulir;
    host().style.setProperty('--fam-bar-h', (el().querySelector('.fam-bar')?.offsetHeight || 0) + 'px');
    pasangPengamat();
  }

  const undoHtml = () => `<div class="fam-undo" role="status"><span>${esc(st.undo.pesan)}</span><button type="button" data-undo>Urungkan</button></div>`;

  // scroll tak terbatas: sentinel di dasar daftar menambah family yang digambar
  function pasangPengamat() {
    pengamat?.disconnect();
    const lagi = el().querySelector('#famLagi');
    if (!lagi || !('IntersectionObserver' in window)) return;
    pengamat = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) tambah(); }, { root: host(), rootMargin: '400px' });
    pengamat.observe(lagi);
  }
  async function tambah() {
    if (st.memuat) return;
    st.memuat = true;
    st.tampil += TAMPIL_AWAL;
    try { await lengkapi(); } finally { st.memuat = false; }
  }

  // harga & stok diambil untuk family yang tampil, lalu kartu digambar ulang
  async function lengkapi() {
    render();
    const rows = tampilkan().flatMap((f) => [...f.kls, ...f.aesculap]).flatMap((b) => [b, ...b.varian]).filter((p) => p.harga_ekat === undefined);
    if (!rows.length) return;
    try { await Promise.all([harga(rows), stok(rows)]); } catch (e) { showToast('Harga/stok gagal dimuat: ' + e.message, 'error'); }
    render();
  }

  function setFokus(id, gulir = true) {
    st.fokus = id;
    el().querySelectorAll('.fam-grup.is-fokus').forEach((g) => g.classList.remove('is-fokus'));
    const g = [...el().querySelectorAll('.fam-grup')].find((x) => x.dataset.f === id);
    if (!g) return;
    g.classList.add('is-fokus');
    if (gulir) g.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  async function geser(langkah) {
    const hal = tampilkan();
    let i = hal.findIndex((f) => f.id === st.fokus) + langkah;
    if (i >= hal.length && tersaring().length > hal.length) { await tambah(); return geser(langkah); }
    i = Math.min(Math.max(i, 0), hal.length - 1);
    if (hal[i]) setFokus(hal[i].id);
  }
  // setelah memutuskan: maju ke family berikutnya yang belum diputuskan (kalau tidak ada, tetap di tempat)
  function lanjut(dari) {
    const hal = tampilkan();
    const mulai = hal.findIndex((f) => f.id === dari);
    const berikut = hal.slice(mulai + 1).find((f) => statusFamily(f) === 'belum' && !st.baru.has(f.id));
    if (berikut) setFokus(berikut.id);
  }

  async function putuskanBanyak(daftar, status) {
    if (st.sibuk || !daftar.length) return;
    st.sibuk = true;
    const selesai = [];
    for (const f of daftar) {
      const sebelum = potret(f, st.status);
      if (!await putuskan(f, status)) break;
      selesai.push({ f, sebelum });
    }
    st.sibuk = false;
    if (!selesai.length) return;
    selesai.forEach(({ f }) => { st.baru.add(f.id); st.lipat.add(f.id); });
    clearTimeout(st.undoTimer);
    const aksi = status === 'setuju' ? 'Disetarakan' : 'Ditandai bukan barang sama';
    st.undo = { selesai, pesan: selesai.length === 1 ? `${aksi} · ${selesai[0].f.nama}` : `${aksi} · ${selesai.length} family` };
    st.undoTimer = setTimeout(() => { st.undo = null; el().querySelector('.fam-undo')?.remove(); }, UNDO_MS);
    const terakhir = selesai[selesai.length - 1].f.id;
    render();
    lanjut(terakhir);
  }

  async function urungkan() {
    const u = st.undo;
    if (!u || st.sibuk) return;
    clearTimeout(st.undoTimer);
    st.undo = null;
    st.sibuk = true;
    let gagal = false;
    for (const { f, sebelum } of u.selesai) {
      if (!await tulis(f, null, sebelum)) { gagal = true; break; }
      st.baru.delete(f.id); st.lipat.delete(f.id);
    }
    st.sibuk = false;
    st.fokus = u.selesai[0].f.id;
    render();
    if (!gagal) { setFokus(st.fokus); showToast('Keputusan dikembalikan', 'info'); }
  }

  async function ekspor(tombol) {
    const putus = putusSemua();
    tombol.disabled = true;
    try {
      await stok([...new Set(putus.flatMap((f) => [...f.kls, ...f.aesculap].flatMap((b) => b.varian)))]);
      await exportGudang(putus.map((f) => ({ nama: f.nama, brand: f.brand, status: statusFamily(f), catatan: f.catatanList, produk: [...f.aesculap, ...f.kls].flatMap((b) => b.varian) })),
        { denganGambar: st.gambar }, (n, total) => { tombol.textContent = `Menyiapkan gambar ${n}/${total}`; });
    } catch (e) {
      showToast('Export gagal: ' + e.message, 'error');
    }
    render();
  }

  // Bandingkan di tingkat family: produk pertama tiap sisi (kalau satu sisi kosong, dua produk pertama yang ada)
  async function bandingkanFamily(f) {
    const p = [f.kls[0], f.aesculap[0], ...f.kls.slice(1), ...f.aesculap.slice(1)].filter(Boolean);
    if (p.length < 2) { showToast('Family ini hanya punya satu produk', 'info'); return; }
    if (K.cmpPin) await K.klikBanding(K.cmpPin); // lepas pilihan A lama
    await K.klikBanding(p[0].kode_produk);
    await K.klikBanding(p[1].kode_produk);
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

  function kilat(tombol) {
    tombol.classList.add('ok');
    setTimeout(() => tombol.classList.remove('ok'), 1000);
  }

  async function cariPasangan(tombol) {
    tombol.disabled = true;
    tombol.textContent = 'Mencocokkan…';
    try {
      const [master, produk] = await Promise.all([
        semua(() => S.sb.from('master_produk').select('kode_asli, deskripsi_vendor').order('id')),
        semua(() => S.sb.from('produk').select('kode_asli').eq('tipe', 'INSTRUMENT').eq('is_active', true).order('id')),
      ]);
      const rapi = (k) => String(k || '').trim().toUpperCase();
      const dijual = new Set(produk.map((p) => rapi(p.kode_asli)));
      const usulan = cocokkan(master.filter((m) => dijual.has(rapi(m.kode_asli))));
      const n = (x) => usulan.filter((u) => u.peringkat === x).length;
      const ya = await crudConfirm(`Ditemukan ${usulan.length} usulan (A ${n('A')}, B ${n('B')}, C ${n('C')}).\nSemua usulan lama yang belum diputuskan akan diganti. Keputusan yang sudah ada tetap.`,
        { title: 'Ganti usulan', okLabel: 'Ganti usulan', danger: true });
      if (ya) {
        const { error } = await S.sb.rpc('usulkan_kode', { p_baris: usulan });
        if (error) throw error;
        return (await load()) ? lengkapi() : undefined;
      }
    } catch (e) { showToast('Gagal mencocokkan: ' + e.message, 'error'); }
    render();
  }

  async function klik(e) {
    const salinan = e.target.closest('[data-copy]');
    if (salinan) {
      const label = salinan.dataset.copyLabel || 'Teks';
      if (!salinan.classList.contains('cp')) return salin(salinan.dataset.copy, label);
      try { await navigator.clipboard.writeText(salinan.dataset.copy); kilat(salinan); } catch { showToast('Gagal menyalin', 'error'); }
      return;
    }
    const grup = e.target.closest('.fam-grup');
    if (grup && grup.dataset.f !== st.fokus && !e.target.closest('[data-k]')) setFokus(grup.dataset.f, false);
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset, p = d.kode ? perKode(d.kode) : null;
    if (b.classList.contains('btn-lihat-gambar')) return lihatGambar(p);
    if (b.classList.contains('btn-copy-produk')) return salin(`${p.nama_produk}\n${p.kode_produk}${p.harga_ekat ? '\n' + K.rupiah(p.harga_ekat) : ''}`, 'Info produk');
    if (b.classList.contains('btn-edit-produk')) return S.openEdit(p.id);
    if (d.undo !== undefined) return urungkan();
    if (d.lipat) { st.lipat.has(d.lipat) ? st.lipat.delete(d.lipat) : st.lipat.add(d.lipat); return render(); }
    if (d.banding) return bandingkanFamily(cariFamily(d.banding));
    if (st.sibuk) return;
    if (d.filter) { st.filter = d.filter; st.tampil = TAMPIL_AWAL; st.baru.clear(); return lengkapi(); }
    if (d.tingkat) { st.peringkat = d.tingkat; st.tampil = TAMPIL_AWAL; st.baru.clear(); return lengkapi(); }
    if (d.lagi !== undefined) return tambah();
    if (d.export !== undefined) return ekspor(b);
    if (d.cocok !== undefined) return cariPasangan(b);
    if (d.massal !== undefined) {
      const target = tampilkan().filter((f) => statusFamily(f) === 'belum');
      el().querySelector('.fam-more')?.removeAttribute('open');
      if (!target.length || st.peringkat !== 'A') return;
      const ya = await crudConfirm(`Setarakan ${target.length} family peringkat A yang sedang tampil sekaligus, tanpa dibaca satu per satu?\nKamu bisa mengurungkannya lewat tombol Urungkan (Z) beberapa detik setelahnya.`,
        { title: 'Setarakan banyak sekaligus', okLabel: `Ya, setarakan ${target.length}`, danger: true });
      return ya ? putuskanBanyak(target, 'setuju') : undefined;
    }
    if (d.k) { const f = cariFamily(d.k); if (f) return putuskanBanyak([f], d.s || 'setuju'); }
  }

  // Pintasan hanya aktif di tab Family, di luar kolom isian dan dialog. Fase capture supaya j/k milik tabel Produk tidak ikut jalan.
  function tombolPintas(e) {
    if (!mount.isConnected) { document.removeEventListener('keydown', tombolPintas, true); return; }
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (document.getElementById('appWrap')?.dataset.view !== 'family' || !host().offsetParent) return;
    const t = e.target;
    if (t && t.closest && t.closest('input,textarea,select,[contenteditable="true"],[role="menu"],summary')) return;
    if (document.querySelector('.modal-overlay.open, .confirm-overlay.open, .cmdk-overlay.open, .cmp-lb.on, #set-banding-modal.open')) return;
    const aksi = { s: () => st.fokus && putuskanBanyak([cariFamily(st.fokus)], 'setuju'), b: () => st.fokus && putuskanBanyak([cariFamily(st.fokus)], 'tolak'),
      j: () => geser(1), k: () => geser(-1), z: urungkan }[e.key.toLowerCase()];
    if (!aksi) return;
    e.preventDefault(); e.stopImmediatePropagation();
    aksi();
  }
  document.addEventListener('keydown', tombolPintas, true);

  el().addEventListener('click', klik);
  el().addEventListener('change', (e) => {
    if (e.target.id === 'famGambar') { st.gambar = e.target.checked; return; }
    if (e.target.id !== 'famQ') return;
    st.q = e.target.value.trim();
    st.tampil = TAMPIL_AWAL;
    st.baru.clear();
    lengkapi();
  });
  S.loadFamily = async () => { if (await load()) lengkapi(); };
}
