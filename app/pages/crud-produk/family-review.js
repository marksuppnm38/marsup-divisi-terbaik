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
    <header class="fc-top">
      <span class="fc-nama" data-copy="${nama}" data-copy-label="Nama produk" title="${nama} — klik untuk salin">${nama || '—'}</span>
      <span class="fc-tools">
        <button type="button" class="fc-tool btn-lihat-gambar" data-kode="${kode}" title="Lihat gambar" aria-label="Lihat gambar"><i class="ti ti-eye"></i></button>
        <button type="button" class="fc-tool btn-copy-produk" data-kode="${kode}" title="Salin info produk" aria-label="Salin info produk"><i class="ti ti-copy"></i></button>
        <button type="button" class="fc-tool btn-edit-produk" data-kode="${kode}" title="Edit produk ini" aria-label="Edit produk ini"><i class="ti ti-settings"></i></button>
      </span>
    </header>
    <div class="fc-kode">
      ${chip(adaAsli ? asli : (p.kode_produk || ''), adaAsli ? 'Kode asli' : 'Kode', 'fc-asli', adaAsli ? 'Kode asli' : 'Kode produk')}
      ${adaAsli ? chip(p.kode_produk || '', 'Kode produk', 'fc-kp', 'Kode produk') : ''}
      ${p.no_akd ? chip(p.no_akd, 'No. AKD', 'fc-akd', 'No. AKD') : ''}
    </div>
    ${spekHtml}
    <footer class="fc-meta"><span class="fc-stok${stokKelas}">Stok ${stok}</span><span>${harga}</span>${ekat}</footer>
  </article>`;
}
