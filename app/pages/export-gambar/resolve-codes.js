// export-gambar / resolve-codes.js
// Cocokkan kode yang diketik ke file di bucket TANPA me-list seluruh bucket (itu yang bikin
// tab Satuan lama: ribuan nama file diunduh dulu hanya untuk mencari maksimal 4).
// Urutan: indeks yang kebetulan sudah ada -> tabel produk + sign path langsung (1 request batch)
// -> pencarian nama per kode (hanya untuk sisa, mis. beda huruf besar/kecil).
// Tanpa DOM / global: semua akses jaringan disuntik dari luar.

export const stripExtKey = (t) => String(t).trim().toLowerCase().replace(/\.[a-z0-9]{2,5}$/i, '');
const stripExt = (t) => String(t).trim().replace(/\.[a-z0-9]{2,5}$/i, '');

// lookupProduk(codes) -> Map<KODE_PRODUK_UPPER, {kode_produk, kode_asli}>
// signPaths(paths)    -> Map<path, url | ''>   ('' = file tidak ada)
// searchName(term)    -> string[]              (nama file di bucket yang cocok dengan term)
export async function resolveCodes({ lines, index, lookupProduk, signPaths, searchName }) {
  const byLine = new Map();  // baris -> id (nama file tanpa ekstensi)
  const labels = new Map();  // id -> kode_produk
  let dbError = null;

  const rest = lines.filter((line) => {
    const hit = index.get(stripExtKey(line));
    if (hit) byLine.set(line, hit.id);
    return !hit;
  });
  if (!rest.length) return { byLine, labels, notFound: [], dbError };

  let produk = new Map();
  try {
    produk = await lookupProduk([...new Set(rest.flatMap((l) => [l, l.toUpperCase()]))]);
  } catch (err) {
    dbError = err; // kode yang = nama file masih bisa ketemu
  }

  const plans = rest.map((line) => {
    const pr = produk.get(line.toUpperCase());
    const asli = pr && pr.kode_asli ? String(pr.kode_asli) : null;
    const typed = stripExt(line);
    return { line, pr, asli, candidates: [...new Set([typed, typed.toUpperCase(), asli].filter(Boolean))] };
  });
  const found = (plan, id) => {
    byLine.set(plan.line, id);
    if (plan.asli && stripExtKey(plan.asli) === stripExtKey(id)) labels.set(id, plan.pr.kode_produk);
  };

  const urls = await signPaths([...new Set(plans.flatMap((p) => p.candidates.map((c) => `${c}.png`)))]);
  const missing = plans.filter((plan) => {
    const id = plan.candidates.find((c) => urls.get(`${c}.png`));
    if (id) found(plan, id);
    return !id;
  });

  await Promise.all(missing.map(async (plan) => {
    for (const term of [stripExt(plan.line), plan.asli].filter(Boolean)) {
      const name = (await searchName(term)).find((n) => /\.png$/i.test(n) && stripExtKey(n) === stripExtKey(term));
      if (name) return found(plan, stripExt(name));
    }
  }));

  return { byLine, labels, notFound: lines.filter((l) => !byLine.has(l)), dbError };
}
