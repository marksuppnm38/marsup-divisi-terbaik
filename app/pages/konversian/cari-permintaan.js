// Cari Riwayat berdasarkan teks Permintaan RS (permintaan_item.raw_text).
// Semua token harus ada di SATU baris permintaan (AND).
export const BATAS_PERMINTAAN = 800;

export function queryPermintaan(tokens) {
  const cond = '(' + tokens.map((t) => `raw_text.ilike.*${t}*`).join(',') + ')';
  return `permintaan_item?and=${encodeURIComponent(cond)}&select=raw_text,qty:qty_diminta,permintaan_rs!inner(sesi_id)&permintaan_rs.sesi_id=not.is.null&limit=${BATAS_PERMINTAAN}`;
}

export function kelompokkanPermintaan(rows) {
  const map = new Map(); // String(sesiId) -> [{teks, qty}]
  for (const r of rows || []) {
    const id = r.permintaan_rs && r.permintaan_rs.sesi_id;
    if (id == null) continue;
    const arr = map.get(String(id)) || [];
    if (!arr.some((x) => x.teks === r.raw_text && x.qty === r.qty)) arr.push({ teks: r.raw_text, qty: r.qty });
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
