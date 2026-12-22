// Tab Family sebagai ANTREAN REVIEW: logika murni (tanpa DOM/database, bisa dites di Node) + kartu ringan.
// Kartu ini sengaja bukan kartu Konversian (shared/kartu-produk.js): keputusan setara/bukan bergantung pada
// spesifikasi & ukuran, bukan harga, jadi spesifikasi tampil, perbedaannya disorot, harga/stok jadi baris redup.

const MASKER = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const norm = (w) => String(w).toUpperCase().replace(MASKER, '');

/** 'belum' | 'setuju' | 'tolak'. Satu anggota belum/usulan => seluruh family masih belum diputuskan. */
export function statusFamily(f, status) {
  const s = f.anggota.map(([kunci, id]) => status.get(kunci + '#' + id));
  if (s.some((x) => !x || x === 'usulan')) return 'belum';
  return s.every((x) => x === 'setuju') ? 'setuju' : 'tolak';
}

/** { total, putus } — putus = family yang sudah setara atau ditolak. */
export function progres(family, status) {
  let putus = 0;
  for (const f of family) if (statusFamily(f, status) !== 'belum') putus++;
  return { total: family.length, putus };
}

/**
 * Keadaan sebelum keputusan, dikelompokkan per (model, status lama) supaya bisa dikembalikan lewat
 * putuskan_model yang sama. Status kosong dikembalikan sebagai 'usulan' (nilai bawaan tabel).
 */
export function potret(f, status) {
  const g = new Map();
  for (const [kunci, id] of f.anggota) {
    const lama = status.get(kunci + '#' + id) || 'usulan';
    const k = kunci + '\u0000' + lama;
    if (!g.has(k)) g.set(k, { kunci, status: lama, ids: [] });
    g.get(k).ids.push(id);
  }
  return [...g.values()];
}

/** Kumpulan kata (huruf besar, tanda baca di tepi dibuang) dari beberapa teks. */
export function kumpulanKata(teks) {
  const s = new Set();
  for (const t of teks) for (const w of String(t ?? '').split(/\s+/)) { const n = norm(w); if (n) s.add(n); }
  return s;
}

/** Teks spesifikasi dengan <mark> pada kata yang TIDAK ada di sisi lawan. Lawan kosong => tanpa sorotan. */
export function sorotBeda(teks, lawan, esc) {
  return String(teks ?? '').split(/(\s+)/).map((w) => {
    const n = norm(w);
    return n && lawan.size && !lawan.has(n) ? `<mark class="df">${esc(w)}</mark>` : esc(w);
  }).join('');
}

/** Sejajarkan dua sisi per baris: baris ke-i berisi anggota ke-i tiap sisi (null bila habis). Urut tetap menurut kode asli. */
export function barisSisi(kls, aesculap) {
  const urut = (l) => [...l].sort((a, b) => String(a.kode_asli).localeCompare(String(b.kode_asli)) || String(a.kode_produk).localeCompare(String(b.kode_produk)));
  const a = urut(kls), b = urut(aesculap);
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i] || null, b[i] || null]);
}

const gram = (v) => (v == null || v === '' ? null : Number(v));

/**
 * Kartu ringan untuk review. S: { escapeHtmlAttr, rupiah, parseLinkV6 }.
 * lawan: { kata: Set kata spesifikasi sisi lawan, berat: Set berat sisi lawan }
 */
export function kartuReviewHtml(S, p, lawan = { kata: new Set(), berat: new Set() }) {
  const e = S.escapeHtmlAttr;
  const kode = e(p.kode_produk || ''), nama = e(p.nama_produk || '');
  const asli = String(p.kode_asli || '').trim();
  const adaAsli = !!asli && asli.toLowerCase() !== String(p.kode_produk || '').trim().toLowerCase();
  const chip = (nilai, label, kelas, judul) => `<button type="button" class="cp ${kelas}" data-copy="${e(nilai)}" data-copy-label="${label}" title="${judul} — klik untuk salin"><span class="cp-t">${e(nilai)}</span><i class="ti ti-copy" aria-hidden="true"></i></button>`;

  const berat = gram(p.berat_gram);
  const beratBeda = berat != null && lawan.berat.size > 0 && !lawan.berat.has(berat);
  const spek = p.spesifikasi ? sorotBeda(p.spesifikasi, lawan.kata, e) : '';
  const spekHtml = (spek || berat != null)
    ? `<p class="fc-spek">${spek || '<span class="fc-nol">Spesifikasi kosong</span>'}${berat != null ? ` <span class="fc-berat">${beratBeda ? `<mark class="df">${berat} g</mark>` : berat + ' g'}</span>` : ''}</p>`
    : '<p class="fc-spek"><span class="fc-nol">Spesifikasi kosong</span></p>';

  const muat = p.harga_ekat === undefined;
  const qty = p.stok_qty;
  const stok = qty == null || qty === '' ? (muat ? '…' : '-') : String(qty);
  const stokKelas = qty == null || qty === '' ? '' : Number(qty) >= 1 ? ' is-ada' : ' is-habis';
  const hargaNum = p.harga_ekat ? Number(p.harga_ekat) : null;
  const harga = muat ? '…' : hargaNum ? `${e(S.rupiah(hargaNum))}${p.tahun_harga ? ' · ' + e(String(p.tahun_harga)) : ''}` : 'Harga belum ada';
  const ekat = S.parseLinkV6(p.link_v6).state === 'bersih' ? '<span title="Ada di e-Katalog v6">e-Kat</span>' : '';

  return `<article class="fc" data-kode="${kode}">
    <div class="fc-top">
      <span class="fc-nama" data-copy="${nama}" data-copy-label="Nama produk" title="${nama} — klik untuk salin">${nama || '—'}</span>
      ${p.kode_produk ? `<span class="fc-tools">
        <button type="button" class="fc-tool btn-lihat-gambar" data-kode="${kode}" title="Lihat gambar" aria-label="Lihat gambar"><i class="ti ti-eye"></i></button>
        <button type="button" class="fc-tool btn-copy-produk" data-kode="${kode}" title="Salin info produk" aria-label="Salin info produk"><i class="ti ti-copy"></i></button>
        <button type="button" class="fc-tool btn-edit-produk" data-kode="${kode}" title="Edit produk ini" aria-label="Edit produk ini"><i class="ti ti-settings"></i></button>
      </span>` : ''}
    </div>
    <div class="fc-kode">
      ${chip(adaAsli ? asli : (p.kode_produk || ''), adaAsli ? 'Kode asli' : 'Kode', 'fc-asli', adaAsli ? 'Kode asli' : 'Kode produk')}
      ${adaAsli && p.kode_produk && !(p.varian?.length > 1) ? chip(p.kode_produk || '', 'Kode produk', 'fc-kp', 'Kode produk') : ''}
      ${p.no_akd && !(p.varian?.length > 1) ? chip(p.no_akd, 'No. AKD', 'fc-akd', 'No. AKD') : ''}
    </div>
    ${spekHtml}
    ${p.varian?.length > 1 ? `<details class="fc-varian"><summary>${p.varian.length} kode produk</summary>${p.varian.map((v) => `<div>${chip(v.kode_produk || '', 'Kode produk', 'fc-kp', 'Kode produk')} ${e(v.brand || '')} ${v.no_akd ? 'AKD ' + e(v.no_akd) : ''} ${v.harga_ekat ? e(S.rupiah(Number(v.harga_ekat))) : ''} <button type="button" class="fc-tool btn-edit-produk" data-kode="${e(v.kode_produk || '')}" aria-label="Edit produk ini"><i class="ti ti-settings"></i></button></div>`).join('')}</details>` : ''}
    <footer class="fc-meta">${p.kode_produk ? `<span class="fc-stok${stokKelas}">Stok ${stok}</span><span>${harga}</span>${ekat}` : '<span>Belum ada di tabel produk</span>'}</footer>
  </article>`;
}

const rapiKode = (s) => String(s || '').trim().toUpperCase();

/** pasangan kode_setara + produk + master -> family; tiap sisi berisi SATU entri per kode asli (varian = semua produknya). */
export function familyPerKode(pasangan, produk, master) {
  const varian = new Map();
  for (const p of produk) { const k = rapiKode(p.kode_asli); (varian.get(k) || varian.set(k, []).get(k)).push(p); }
  const nama = new Map(master.map((m) => [rapiKode(m.kode_asli), m.deskripsi_vendor]));
  const induk = new Map();
  const akar = (k) => { while (induk.has(k)) k = induk.get(k); return k; };
  for (const r of pasangan) { const x = akar(r.kode_aesculap), y = akar(r.kode_kls); if (x !== y) induk.set(y, x); }
  const per = new Map();
  for (const r of pasangan) {
    if (![r.kode_kls, r.kode_aesculap].every((k) => varian.has(k) || nama.get(k))) continue;
    const id = akar(r.kode_aesculap);
    const f = per.get(id) || per.set(id, { id, peringkat: 'A', anggota: [], kls: new Set(), aes: new Set(), catatan: new Map() }).get(id);
    if (r.peringkat > f.peringkat) f.peringkat = r.peringkat;
    if (r.catatan) f.catatan.set(r.kode_aesculap, r.catatan);
    f.anggota.push([r.kode_kls, r.kode_aesculap]); f.kls.add(r.kode_kls); f.aes.add(r.kode_aesculap);
  }
  const barang = (kode) => {
    const v = varian.get(kode);
    // ada di master tapi belum ada produknya: tetap tampil, tanpa harga/stok
    if (!v) return { kode_asli: kode, kode_produk: '', nama_produk: nama.get(kode), spesifikasi: null, harga_ekat: null, varian: [] };
    return { ...v[0], nama_produk: nama.get(kode) || v[0].nama_produk, spesifikasi: v.map((p) => p.spesifikasi).find(Boolean) || null, varian: v };
  };
  return [...per.values()].map((f) => {
    const kls = [...f.kls].map(barang), aesculap = [...f.aes].map(barang);
    const brand = [...new Set([...kls, ...aesculap].flatMap((b) => b.varian.map((p) => p.brand)).filter(Boolean))].join(', ');
    return { ...f, kls, aesculap, brand, catatan: [...f.catatan].map(([k, v]) => `${k}: ${v}`).join(' | '), catatanList: [...f.catatan] };
  });
}
