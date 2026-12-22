// Cari Riwayat berdasarkan teks Permintaan RS (permintaan_item.raw_text).
// Semua token harus ada di SATU baris permintaan (AND).
export const BATAS_PERMINTAAN = 800;

export function queryPermintaan(tokens, { tautan = true } = {}) {
  const cond = '(' + tokens.map((t) => `raw_text.ilike.*${t}*`).join(',') + ')';
  const produk = tautan ? 'matched_kode_produk,permintaan_item_produk(kode_produk),' : '';
  return `permintaan_item?and=${encodeURIComponent(cond)}&select=raw_text,qty:qty_diminta,${produk}permintaan_rs!inner(sesi_id)&permintaan_rs.sesi_id=not.is.null&limit=${BATAS_PERMINTAAN}`;
}

export function kelompokkanPermintaan(rows) {
  const map = new Map(); // String(sesiId) -> [{teks, qty, kodes}]
  for (const r of rows || []) {
    const id = r.permintaan_rs && r.permintaan_rs.sesi_id;
    if (id == null) continue;
    const arr = map.get(String(id)) || [];
    let x = arr.find((a) => a.teks === r.raw_text && a.qty === r.qty);
    if (!x) arr.push(x = { teks: r.raw_text, qty: r.qty, kodes: [] });
    for (const k of [r.matched_kode_produk, ...(r.permintaan_item_produk || []).map((p) => p.kode_produk)]) {
      if (k && !x.kodes.includes(k)) x.kodes.push(k);
    }
    map.set(String(id), arr);
  }
  return map;
}
// "Persis" = kata kunci sebagai satu frasa di awal kata: "s hook" kena "S-Hook"/"SHook", bukan "Serumen hook".
export function frasaRe(tokens, flags = 'i') {
  const kata = (tokens || []).join(' ').split(/[\s\-./]+/).filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return kata.length ? new RegExp('(?<![a-z0-9])(' + kata.join('[\\s\\-./]*') + ')', flags) : null;
}

// Potongan teks berselang-seling [biasa, sorot, biasa, …]. Yang disorot: frasa utuh; kalau frasa tidak ada,
// hanya KATA UTUH. Token satu huruf tidak pernah disorot sendirian.
export function pecahSorot(text, tokens) {
  const raw = String(text == null ? '' : text);
  const kata = (tokens || []).join(' ').split(/[\s\-./]+/).filter(Boolean);
  const frasa = kata.join('').length > 1 ? frasaRe(tokens, 'gi') : null;
  if (frasa && raw.search(frasa) >= 0) return raw.split(frasa);
  const utuh = kata.filter((k) => k.length > 1).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return utuh.length ? raw.split(new RegExp(`(?<![a-z0-9])(${utuh.join('|')})(?![a-z0-9])`, 'gi')) : [raw];
}

const rata = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Satukan baris "Diminta" dengan barang yang cocok (lewat tautan kode, atau teksnya sama).
// minta: [{teks,qty,kodes}], barang: [{kode,nama,qty}], isi: Map(kode -> {nama,qty}) seluruh isi sesi.
// Yang kena frasa (re) ditaruh paling depan.
export function gabungBarang(minta, barang, isi, re) {
  const out = [], terpakai = new Set();
  const cocokKode = new Map((barang || []).map((b) => [b.kode, b]));
  for (const m of minta || []) {
    const kode = (m.kodes || [])[0]
      || ((barang || []).find((b) => rata(b.nama) === rata(m.teks)) || {}).kode || null;
    const b = kode ? (cocokKode.get(kode) || (isi && isi.get(kode))) : null;
    (m.kodes || []).forEach((k) => terpakai.add(k));
    if (kode) terpakai.add(kode);
    const nama = b ? b.nama : kode;
    const sama = nama && rata(nama) === rata(m.teks);
    out.push({ diminta: sama ? null : m.teks, nama: nama || null, kode, qty: b && b.qty != null ? b.qty : m.qty });
  }
  for (const b of barang || []) {
    if (!terpakai.has(b.kode)) out.push({ diminta: null, nama: b.nama || b.kode, kode: b.kode, qty: b.qty });
  }
  const lihat = new Set();
  const unik = out.filter((e) => {
    const k = `${rata(e.diminta)}|${rata(e.nama)}`;
    return lihat.has(k) ? false : (lihat.add(k), true);
  });
  const kena = (e) => (re && [e.diminta, e.nama, e.kode].some((v) => re.test(String(v || ''))) ? 1 : 0);
  return unik.sort((a, b) => kena(b) - kena(a));
}
