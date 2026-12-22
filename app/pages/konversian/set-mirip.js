// SET-MIRIP — penilaian `diset:clipboard`: seberapa banyak isi Clipboard bisa dipenuhi sebuah SET.
// Tingkatan per item (dipakai yang tertinggi):
//   persis  1     produk yang sama
//   setara  0.95  satu grup di v_produk_setara (keputusan "setuju" di halaman Family)
//   sub     0.8   substitusi menurut bandingkan_input_set (famili sama, ukuran dekat)
//   ukuran  0.4   sekeluarga tapi beda ukuran
// Dikali porsi qty yang terpenuhi. Tray/box berbobot kecil. Item SET di luar permintaan hanya mengurangi sedikit.
export const NILAI = { persis: 1, setara: 0.95, sub: 0.8, ukuran: 0.4 };
const DARI_STATUS = { persis: 'persis', substitusi: 'sub', beda_ukuran: 'ukuran' };
export const MAKS_CEK = 40; // SET yang dinilai rinci (1 RPC per SET)

const kunci = (k) => String(k == null ? '' : k).trim().toLowerCase();
export const kodeInput = (c) => String(c.kode_asli || '').trim() || c.kode_produk;
const bobot = (nama) => /^\s*(tray|box|container|kontainer)\b/i.test(nama || '') ? 0.25 : 1;

/**
 * @param items  [{kode, nama, qty, id, setaraIds:Set}]
 * @param isi    [{produk_id, qty, kode:[..]}] baris isi SET yang relevan (persis/setara)
 * @param banding baris hasil bandingkan_input_set
 */
export function nilaiSet(items, isi, banding) {
  const sisa = new Map();                 // kode di SET -> qty yang belum terpakai
  const alias = new Map();                // kode apa pun -> kunci sisa
  for (const l of isi) {
    const k = 'id:' + l.produk_id;
    sisa.set(k, (sisa.get(k) || 0) + l.qty);
    l.kode.forEach(x => alias.set(kunci(x), k));
  }
  const hasil = items.map(it => ({ it, butuh: it.qty, dapat: 0, nilai: 0, jenis: null, pengganti: [] }));
  const pakai = (h, k, jenis, kode) => {
    const n = Math.min(h.butuh, sisa.get(k) || 0);
    if (n <= 0) return;
    sisa.set(k, sisa.get(k) - n);
    h.butuh -= n; h.dapat += n; h.nilai += n * NILAI[jenis];
    if (!h.jenis) h.jenis = jenis;
    if (jenis !== 'persis' && kode) h.pengganti.push(kode);
  };
  // Semua yang persis dulu, baru setara: barang persis milik item lain tidak boleh "dicuri" sebagai pengganti.
  hasil.forEach(h => pakai(h, 'id:' + h.it.id, 'persis'));
  hasil.forEach(h => (h.it.setaraIds || []).forEach(id => {
    const l = isi.find(x => x.produk_id === id);
    pakai(h, 'id:' + id, 'setara', l && l.kode[0]);
  }));
  for (const jenis of ['persis', 'sub', 'ukuran']) {
    for (const r of banding) {
      if (DARI_STATUS[r.status] !== jenis) continue;
      const h = hasil.find(x => kunci(x.it.kode) === kunci(r.input_kode));
      if (!h || h.butuh <= 0) continue;
      let k = alias.get(kunci(r.set_kode));
      if (!k) { k = kunci(r.set_kode); alias.set(k, k); sisa.set(k, Number(r.set_qty) || 1); }
      pakai(h, k, jenis, r.set_kode);
    }
  }
  let total = 0, dapat = 0;
  const hitung = { persis: 0, setara: 0, sub: 0, ukuran: 0, tidak: 0, kurang: 0 };
  const rincian = [];
  for (const h of hasil) {
    const b = bobot(h.it.nama);
    total += b; dapat += b * (h.nilai / h.it.qty);
    hitung[h.jenis || 'tidak']++;
    if (h.jenis && h.butuh > 0) { hitung.kurang++; rincian.push(`${h.it.nama || h.it.kode}: ada ${h.dapat} dari ${h.it.qty}`); }
    if (h.pengganti.length) rincian.push(`${h.it.nama || h.it.kode} → ${h.pengganti.join(', ')}`);
    if (!h.jenis) rincian.push(`${h.it.nama || h.it.kode}: tidak ada`);
  }
  const tambahan = banding.filter(r => r.status === 'hanya_set').length;
  const terpakai = hasil.filter(h => h.jenis).length;
  const fokus = terpakai + tambahan ? terpakai / (terpakai + tambahan) : 0;
  return { skor: total ? (dapat / total) * (0.9 + 0.1 * fokus) : 0, hitung, rincian, input: items.length };
}

const bagi = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, (i + 1) * n));
const inKode = (arr) => arr.map(v => encodeURIComponent(`"${String(v).replace(/"/g, '')}"`)).join(',');

/** @returns Map(set_id -> hasil nilaiSet), urut skor tertinggi. `clip` sudah tanpa item SET. */
export async function setMirip(clip, { rpc, rest, batas = 30, catatan = [] }) {
  const gabung = new Map(); // kode produk -> {kode, nama, qty}
  for (const c of clip) {
    const e = gabung.get(c.kode_produk) || { kodeProduk: c.kode_produk, kode: kodeInput(c), nama: c.nama_produk, qty: 0 };
    e.qty += Number(c.qty) || 1;
    gabung.set(c.kode_produk, e);
  }
  const items = [...gabung.values()];
  const kodeList = [...new Set(items.map(i => i.kode))];
  const opsi = { p_toleransi_mm: 5.01, p_lintas_tc: false };

  // Barang persis + setara milik tiap item, dan SET mana yang memuatnya.
  const prod = [];
  for (const b of bagi(items.map(i => i.kodeProduk), 50)) prod.push(...await rest(`produk?kode_produk=in.(${inKode(b)})&select=id,kode_produk`));
  const idByKode = new Map(prod.map(p => [p.kode_produk, p.id]));
  items.forEach(i => { i.id = idByKode.get(i.kodeProduk); i.setaraIds = new Set(); });
  const ids = items.map(i => i.id).filter(Boolean);
  if (ids.length) {
    try {
      const milik = await rest(`v_produk_setara?produk_id=in.(${ids.join(',')})&select=produk_id,grup_id`);
      const grup = [...new Set(milik.map(m => m.grup_id))];
      const anggota = grup.length ? await rest(`v_produk_setara?grup_id=in.(${grup.join(',')})&select=produk_id,grup_id&limit=5000`) : [];
      for (const i of items) {
        const g = new Set(milik.filter(m => m.produk_id === i.id).map(m => m.grup_id));
        anggota.forEach(a => { if (g.has(a.grup_id) && a.produk_id !== i.id) i.setaraIds.add(a.produk_id); });
      }
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      catatan.push('Data barang setara gagal dibaca, dihitung tanpa itu.');
    }
  }
  const semuaId = [...new Set(items.flatMap(i => [i.id, ...i.setaraIds]).filter(Boolean))];
  const links = [];
  const kodeById = new Map();
  for (const b of bagi(semuaId, 150)) {
    links.push(...await rest(`produk_set_item?produk_id=in.(${b.join(',')})&select=set_id,produk_id,qty&limit=10000`));
    (await rest(`produk?id=in.(${b.join(',')})&select=id,kode_produk,kode_asli`)).forEach(p => kodeById.set(p.id, [p.kode_produk, p.kode_asli].filter(Boolean)));
  }

  // Kandidat: hasil RPC v2 + SET yang memuat paling banyak item (persis/setara), bergantian sampai MAKS_CEK.
  const { data, error } = await rpc('cari_set_mendekati_v2', { kode_list: kodeList, izinkan_substitusi: true, batas: 30, ...opsi });
  if (error) throw new Error(error.message || JSON.stringify(error));
  const kena = new Map();
  for (const l of links) {
    const s = kena.get(l.set_id) || new Set();
    items.forEach(i => { if (i.id === l.produk_id || i.setaraIds.has(l.produk_id)) s.add(i.kodeProduk); });
    kena.set(l.set_id, s);
  }
  const dariIsi = [...kena.keys()].sort((a, b) => kena.get(b).size - kena.get(a).size);
  const dariRpc = (data || []).map(r => r.set_id);
  const kandidat = new Set();
  for (let n = 0; n < Math.max(dariIsi.length, dariRpc.length) && kandidat.size < MAKS_CEK; n++) {
    if (n < dariRpc.length) kandidat.add(dariRpc[n]);
    if (n < dariIsi.length) kandidat.add(dariIsi[n]);
  }

  const hasil = [];
  for (const b of bagi([...kandidat], 6)) {
    hasil.push(...await Promise.all(b.map(async (setId) => {
      const r = await rpc('bandingkan_input_set', { p_set_id: Number(setId), kode_list: kodeList, ...opsi });
      if (r.error) throw new Error(r.error.message || JSON.stringify(r.error));
      const isi = links.filter(l => l.set_id === setId).map(l => ({ produk_id: l.produk_id, qty: Number(l.qty) || 0, kode: kodeById.get(l.produk_id) || [] }));
      return [setId, nilaiSet(items, isi, r.data || [])];
    })));
  }
  return new Map(hasil.filter(([, v]) => v.skor > 0).sort((a, b) => b[1].skor - a[1].skor).slice(0, batas));
}
