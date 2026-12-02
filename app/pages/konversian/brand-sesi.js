// Pemeriksaan brand saat OUTPUT (Export / Record / SPH). Logika MURNI (tanpa DOM / jaringan), dites di Node.
//
// Aturan (keputusan pemilik produk, 2026-12-01):
//  - Tidak ada langkah pilih brand di depan. Brand tidak ditebak dan tidak disimpan di sesi; yang diperiksa adalah ISI Clipboard
//    saat user akan membuat output.
//  - Dikotomi brand (mis. ROBUST vs ADLER) hanya berlaku untuk INSTRUMEN dan SET. UNIT bebas lintas brand dan tidak dihitung.
//  - Semua Instrumen/Set satu brand (apa pun brand-nya) -> langsung lanjut, tanpa popup.
//  - Ada lebih dari satu brand -> SATU popup yang menyebut persis produk mana yang bukan brand utamanya; user memilih lanjut / batal.
//  - Brand tidak bisa dibaca dari server (undefined) = TIDAK DIKETAHUI -> output diblokir (fail-closed), bukan dianggap seragam.
//  - Produk yang tidak punya brand / kodenya tidak ada di tabel produk dihitung sebagai grup "(TANPA BRAND)" -> ikut memicu popup.
//  - Item tanpa field tipe diperlakukan sebagai Instrumen/Set (ketat), bukan Unit.

export const TIPE_BEBAS = 'UNIT';
export const TANPA_BRAND = '(TANPA BRAND)';

export const norm = (b) => String(b == null ? '' : b).trim().toUpperCase();
export const tipeNorm = (t) => String(t == null ? '' : t).trim().toUpperCase();

// Item yang kena dikotomi brand (Instrumen / Set / tipe tak diketahui). UNIT = bebas.
export const kenaDikotomi = (item) => tipeNorm(item && item.tipe) !== TIPE_BEBAS;

// items: [{kode_produk, tipe, nama_produk, _via,...}]
// brandOf(kode) -> undefined (belum/gagal terbaca) | '' (tanpa brand) | 'BRAND'
// -> { ok, alasan, tidakDiketahui:[kode], campur, grup:[{brand, jumlah, items}], jumlahUnitBebas, tandaTangan }
export function analisisBrand({ items, brandOf }) {
  const semua = items || [];
  const dihitung = semua.filter(kenaDikotomi);
  const tidakDiketahui = [];
  const peta = new Map();
  for (const it of dihitung) {
    const raw = brandOf(it.kode_produk);
    if (raw === undefined || raw === null) { tidakDiketahui.push(it.kode_produk); continue; }
    const b = norm(raw) || TANPA_BRAND;
    if (!peta.has(b)) peta.set(b, []);
    peta.get(b).push(it);
  }
  const grup = [...peta].map(([brand, list]) => ({ brand, jumlah: list.length, items: list }))
    .sort((a, b) => b.jumlah - a.jumlah || a.brand.localeCompare(b.brand));
  const campur = grup.length > 1;
  // Tanda tangan komposisi campur: dipakai agar konfirmasi yang SAMA tidak ditanya dua kali (Export lalu Record), tapi
  // begitu isi / brand berubah, ditanya lagi.
  const tandaTangan = campur ? grup.flatMap((g) => g.items.map((i) => `${i.kode_produk}|${g.brand}`)).sort().join(';') : '';
  return {
    ok: tidakDiketahui.length === 0,
    alasan: tidakDiketahui.length ? 'brand_tidak_diketahui' : null,
    tidakDiketahui, campur, grup, jumlahUnitBebas: semua.length - dihitung.length, tandaTangan
  };
}

// Teks popup campur-brand. Produk dari brand yang BUKAN satu-satunya terbanyak disebut satu per satu (dipotong maksPerGrup);
// grup terbanyak hanya disebut jumlahnya. (Urutan ini hanya untuk TAMPILAN; tidak ada keputusan yang diambil dari "mayoritas".)
export function teksPopupCampur(a, { label = 'output', maksPerGrup = 8 } = {}) {
  const g = a.grup;
  const terbanyakTunggal = g.length > 1 && g[0].jumlah > g[1].jumlah;
  const baris = g.map((x, idx) => {
    const kepala = `• ${x.brand} — ${x.jumlah} produk`;
    if (terbanyakTunggal && idx === 0) return kepala;
    const rinci = x.items.slice(0, maksPerGrup).map((i) => `    ${i.kode_produk} — ${i.nama_produk || ''}${i._via ? ` [masuk lewat: ${i._via}]` : ''}`);
    if (x.items.length > maksPerGrup) rinci.push(`    …dan ${x.items.length - maksPerGrup} lainnya`);
    return [kepala + ':', ...rinci].join('\n');
  });
  const unit = a.jumlahUnitBebas ? `\n\n(${a.jumlahUnitBebas} Unit tidak dihitung: boleh lintas brand.)` : '';
  return `Instrumen/Set di Clipboard terdiri dari lebih dari satu brand:\n${baris.join('\n')}${unit}\n\nPastikan RS tujuan memang boleh melihat semuanya. Lanjut ${label}?`;
}

// Ringkas satu baris untuk status di panel Clipboard.
export function ringkasStatus(a) {
  if (!a.grup.length && !a.tidakDiketahui.length) return { teks: '', bahaya: false };
  if (a.tidakDiketahui.length) return { teks: `Memeriksa brand ${a.tidakDiketahui.length} produk…`, bahaya: false };
  if (!a.campur) return { teks: `Brand: ${a.grup[0].brand}`, bahaya: false };
  return { teks: `Campur brand: ${a.grup.map((x) => `${x.brand} ${x.jumlah}`).join(' · ')} — akan ditanyakan saat Export/Record/SPH.`, bahaya: true };
}

// Dua potret isi Clipboard sama? (kode + qty + harga yang ikut ke output).
export function samaIsi(a, b) {
  const x = a || [], y = b || [];
  if (x.length !== y.length) return false;
  const kunci = (i) => [i.kode_produk, i.qty || 1, i.harga_ekat ?? '', i.harga_swasta ?? ''].join('|');
  const sx = x.map(kunci).sort(), sy = y.map(kunci).sort();
  return sx.every((k, i) => k === sy[i]);
}

// Potret imutabel: salinan tiap item (bukan referensi ke objek hidup di S.clipboard), dibekukan.
export function potret(items) {
  return Object.freeze((items || []).map((i) => Object.freeze({ ...i })));
}
