// Summary SPH: susunan kelompok (ruang/kebutuhan) + editan user. Logika murni, tanpa DOM.
// Editan disimpan sebagai selisih per baris (kunci "sumber|kode"), jadi data sesi asli tidak diubah
// dan produk yang baru masuk ke sesi tetap ikut muncul.

const angka = (v, cadangan) => (v === '' || v == null || !Number.isFinite(Number(v)) || Number(v) < 0 ? cadangan : Number(v));

export const summaryAktif = (state, jumlahSumber) => state?.aktif ?? jumlahSumber > 1;

// Judul bawaan tiap sumber: judulAwal (nama RS / ruang yang sudah diberi nama user) atau "Kebutuhan N".
// Dua sumber bernama sama dibedakan " (2)", " (3)" supaya tidak tertukar di editor maupun di cetakan.
function judulBawaan(bagian) {
  const dasar = bagian.map((b, n) => String(b.judulAwal || '').trim() || `Kebutuhan ${n + 1}`);
  const hitung = new Map();
  dasar.forEach((d) => hitung.set(d.toLowerCase(), (hitung.get(d.toLowerCase()) || 0) + 1));
  const urut = new Map();
  return dasar.map((d) => {
    const k = d.toLowerCase();
    if (hitung.get(k) < 2) return d;
    const n = (urut.get(k) || 0) + 1;
    urut.set(k, n);
    return n === 1 ? d : `${d} (${n})`;
  });
}

// bagian: [{ sid, judulAwal, nama?, items }]. Urutan = urutan default kelompok.
// nama = keterangan sumber lengkap (mis. "RS X - IBS · Bidang") yang hanya DITAMPILKAN di editor, tidak dicetak.
export function susunSummary(bagian, state = {}, hargaKey = 'harga_ekat') {
  const ubah = state.baris || {};
  const bawaan = judulBawaan(bagian);
  const awal = new Map(bagian.map((b, n) => [String(b.sid), bawaan[n]]));
  const namaSumber = new Map(bagian.map((b) => [String(b.sid), String(b.nama || '').trim()]));
  const peta = new Map();
  const tambah = (id, judul) => {
    if (!peta.has(id)) peta.set(id, { id, judul: judul || '', judulAwal: awal.get(id) || 'Kebutuhan lain', sumber: namaSumber.get(id) || '', rows: [] });
  };
  for (const k of state.kelompok || []) tambah(String(k.id), k.judul);

  let urutAsal = 0;
  for (const b of bagian) {
    const sid = String(b.sid);
    const unik = new Map();
    for (const it of b.items || []) {
      const qty = Number(it.qty) || 1;
      const ada = unik.get(it.kode_produk);
      if (ada) ada.qty += qty; else unik.set(it.kode_produk, { item: it, qty });
    }
    for (const [kode, { item, qty }] of unik) {
      const key = `${sid}|${kode}`;
      const u = ubah[key] || {};
      const kel = u.kel != null && peta.has(String(u.kel)) ? String(u.kel) : sid;
      tambah(kel);
      const asli = { nama: item.nama_produk || '-', qty, harga: Number(item[hargaKey]) || 0 };
      const r = {
        key, sid, kode, item, asli,
        nama: String(u.nama || '').trim() || asli.nama,
        qty: angka(u.qty, asli.qty) || asli.qty,
        harga: angka(u.harga, asli.harga),
        sembunyi: !!u.sembunyi,
        urut: angka(u.urut, 1e6 + urutAsal++),
      };
      r.total = r.qty * r.harga;
      peta.get(kel).rows.push(r);
    }
  }
  const kelompok = [...peta.values()];
  for (const k of kelompok) {
    k.rows.sort((a, b) => a.urut - b.urut);
    k.subtotal = k.rows.reduce((t, r) => t + (r.sembunyi ? 0 : r.total), 0);
  }
  // asal: sid -> judul bawaan sumbernya, untuk label "dari ..." pada baris yang sudah dipindah ke kelompok lain.
  return { kelompok, total: kelompok.reduce((t, k) => t + k.subtotal, 0), asal: Object.fromEntries(awal) };
}

// Yang benar-benar dicetak: baris tampil, kelompok kosong dibuang.
export function untukCetak(model) {
  const isi = model.kelompok
    .map((k) => ({ ...k, rows: k.rows.filter((r) => !r.sembunyi) }))
    .filter((k) => k.rows.length);
  const banyak = isi.length > 1;
  return isi.map((k) => ({ ...k, judulCetak: k.judul.trim() || (banyak ? k.judulAwal : '') }));
}

// Daftar produk unik (qty dijumlah) untuk lampiran dan pemeriksaan, mengikuti urutan summary.
export function itemLampiran(kelompokCetak, hargaKey = 'harga_ekat') {
  const unik = new Map();
  for (const k of kelompokCetak) {
    for (const r of k.rows) {
      const ada = unik.get(r.kode);
      if (ada) { ada.qty += r.qty; if (!r.harga) ada[hargaKey] = 0; }
      else unik.set(r.kode, { ...r.item, nama_produk: r.nama, qty: r.qty, [hargaKey]: r.harga });
    }
  }
  return [...unik.values()];
}
