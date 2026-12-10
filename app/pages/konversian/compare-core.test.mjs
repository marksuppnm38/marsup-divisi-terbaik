import assert from 'node:assert/strict';
import { modeTersedia, profilProduk, bandingAtribut, ringkasanBeda, teksSelisih, atributToTsv, ketStatus, pilihanKomposisi, petaDariItemSet, setVsSetToTsv, chipPasangan, potongNama, potongKode, urutKandidat } from './compare-core.js';

const gunting = (o) => ({ kode_produk: 'RB-G1', nama_produk: 'Gunting Mayo Lurus 17 cm', tipe: 'INSTRUMENT', brand: 'ROBUST', harga_ekat: 100000, tahun_harga: 2026, no_akd: 'AKD-1', stok_status: 'READY', stok_qty: 5, ...o });
const firm = () => true;

// mode
const P = r => ({ kind: 'produk', row: r }), C = { kind: 'clipboard' };
const set = r => ({ ...r, tipe: 'SET' });
assert.deepEqual(modeTersedia(P(gunting()), P(gunting())).atribut, true);
assert.equal(modeTersedia(P(gunting()), P(gunting())).komposisi, false);
assert.equal(modeTersedia(P(gunting()), C).komposisi, false, 'Clipboard vs non-SET tidak didukung');
assert.ok(modeTersedia(P(gunting()), C).alasan);
assert.deepEqual(modeTersedia(P(set(gunting())), C), { atribut: false, komposisi: true, setSisi: 'a', alasan: '' });
assert.equal(modeTersedia(C, P(set(gunting()))).setSisi, 'b');
const ss = modeTersedia(P(set(gunting())), P(set(gunting({ kode_produk: 'RB-S2' }))));
assert.ok(ss.atribut && ss.komposisi && ss.setSisi === 'a');
assert.equal(modeTersedia(P(gunting()), null).atribut, false);

// atribut
const a = profilProduk(gunting(), { spesifikasi: 'Stainless 17 cm', berat_gram: 120 }, firm);
const b = profilProduk(gunting({ kode_produk: 'RB-G2', nama_produk: 'Gunting Mayo Lurus 17.5 cm', harga_ekat: 125000, tahun_harga: 2025, no_akd: 'AKD-2' }), { spesifikasi: 'Stainless 17.5 cm', berat_gram: 130 }, firm);
const h = bandingAtribut(a, b);
const by = k => h.rows.find(r => r.key === k);
assert.equal(by('brand').beda, false);
assert.equal(by('nama').beda, true);
assert.ok(by('nama').sel.some(s => s.startsWith('ukuran')), 'selisih ukuran terdeteksi dari nama');
assert.ok(by('nama').tokA.some(t => t.mark === 'beda') && by('nama').tokB.some(t => t.mark === 'beda'));
assert.equal(by('harga').selisihRp, 25000);
assert.equal(by('harga').tahunBeda, true);
assert.match(teksSelisih(by('harga')), /B lebih mahal Rp 25\.000 \(25%\).*tahun harga berbeda/);
assert.equal(by('kode').beda, true); assert.equal(by('kode').dihitung, false, 'identitas tidak dihitung beda');
assert.equal(by('akd').dihitung, false);
assert.equal(by('berat').beda, true); assert.match(teksSelisih(by('berat')), /selisih 10/);
assert.equal(by('stok').beda, false);
assert.ok(h.jumlahBeda >= 4);
const tsv = atributToTsv(h, 'A', 'B', true).split('\n');
assert.equal(tsv[0], 'Atribut\tA\tB\tSelisih');
assert.ok(!tsv.some(l => l.startsWith('Kode\t')), 'hanya yang beda: identitas disembunyikan juga');
assert.ok(atributToTsv(h, 'A', 'B', false).split('\n').some(l => l.startsWith('Kode\t')));
// identik → tidak ada beda
const same = bandingAtribut(a, a);
assert.equal(same.jumlahBeda, 0);
// ringkasan "bedanya apa": ukuran dari nama + spesifikasi digabung, identitas tidak ikut
const rk = h.ringkasan, lab = rk.map(c => c.label);
assert.deepEqual(lab.filter(l => l === 'Ukuran').length, 1, 'ukuran dari Nama dan Spesifikasi tidak dobel');
assert.ok(lab.includes('Harga') && lab.includes('Berat'));
assert.ok(!lab.some(l => /kode|akd|kfa/i.test(l)), 'identitas tidak masuk ringkasan');
const hargaChip = rk.find(c => c.label === 'Harga');
assert.equal(hargaChip.a, 'Rp 100.000'); assert.equal(hargaChip.b, 'Rp 125.000'); assert.match(hargaChip.ket, /^\+25%.*tahun beda/);
assert.equal(same.ringkasan.length, 0);
assert.equal(teksSelisih(by('kode')), '', 'identitas tidak menulis "Beda"');

// stok: status sama, jumlah beda → bukan perbedaan, hanya info
const s1 = profilProduk(gunting({ stok_qty: 5 }), {}, firm), s2 = profilProduk(gunting({ stok_qty: 31 }), {}, firm);
const hs = bandingAtribut(s1, s2), stokRow = hs.rows.find(r => r.key === 'stok');
assert.equal(stokRow.beda, false); assert.equal(stokRow.info, 'jumlah berbeda');
const s3 = profilProduk(gunting({ stok_status: 'KOSONG', stok_qty: 0 }), {}, firm);
assert.equal(bandingAtribut(s1, s3).rows.find(r => r.key === 'stok').beda, true, 'status stok beda = perbedaan');


// komposisi
const ctxClip = { listKind: 'clipboard', labSet: 'SET X', labList: 'Clipboard' };
const ctxSet = { listKind: 'set', labSet: 'SET A', labList: 'SET B' };
assert.equal(ketStatus('hanya_input', ctxClip), 'Tidak terdapat di SET');
assert.equal(ketStatus('hanya_set', ctxClip), 'Tidak diminta');
assert.equal(ketStatus('hanya_input', ctxSet), 'Hanya di SET B');
assert.equal(ketStatus('hanya_set', ctxSet), 'Hanya di SET A');
assert.equal(pilihanKomposisi(ctxSet).substitusi[1][0], 'ganti');
assert.deepEqual(pilihanKomposisi(ctxSet).substitusi.map(o => o[1]), ['Pakai A', 'Pakai B']);
assert.deepEqual(pilihanKomposisi({ ...ctxClip, setDiKiri: false }).substitusi, [['ganti', 'Pakai A'], ['tetap', 'Pakai B']], 'SET di B: urutan tetap A lalu B');

// baris tertutup: chip dari data RPC saja
const pas = { status: 'beda_ukuran', selisihMm: 20, setNama: 'HAEM. FORCEPS, CVD., 12 CM', inNama: 'HAEM. FORCEPS, CVD., 14 CM', setQty: 4, inQty: 6 };
assert.deepEqual(chipPasangan(pas, ctxSet).map(c => c.teks), ['Ukuran Δ 2 cm', 'Qty 4 → 6']);
assert.deepEqual(chipPasangan(pas, { ...ctxClip, setDiKiri: false }).map(c => c.teks), ['Ukuran Δ 2 cm', 'Qty 6 → 4'], 'qty mengikuti letak A → B');
assert.deepEqual(chipPasangan({ status: 'hanya_set' }, ctxSet), [{ teks: 'Hanya di A', jenis: 'netral' }]);
assert.deepEqual(chipPasangan({ status: 'persis', setQty: 1, inQty: 1 }, ctxSet), [{ teks: 'Sesuai', jenis: 'sama' }]);
assert.deepEqual(urutKandidat('HOOKLET, GUTHRIE, SHARP, 16 CM', [{ nama: 'BOWL, METAL, 16 CM' }, { nama: 'HOOKLET, DESMARRES, 16 CM' }, { nama: 'HOOKLET, GUTHRIE, BLUNT' }]).map(k => k.nama),
  ['HOOKLET, GUTHRIE, BLUNT', 'HOOKLET, DESMARRES, 16 CM', 'BOWL, METAL, 16 CM'], 'kata sama terbanyak di atas, satuan CM tidak dihitung');
const [na, nb] = potongNama(pas.setNama, pas.inNama);
assert.deepEqual(na.filter(p => p.beda).map(p => p.t), ['12 CM']);
assert.deepEqual(nb.filter(p => p.beda).map(p => p.t), ['14 CM']);
assert.deepEqual(potongKode('RB13-KE311-B012-U07', 'RB13-KE311-B014-U07')[1].filter(p => p.beda).map(p => p.t), ['B014']);
const peta = petaDariItemSet([{ kode_produk: 'K1', nama_produk: 'Pean', qty: 2 }, { kode_produk: 'K1', nama_produk: 'Pean', qty: 1 }, { kode_produk: 'K2', nama_produk: 'Klem' }, {}]);
assert.deepEqual([...peta], [['K1', { nama: 'Pean', qty: 3 }], ['K2', { nama: 'Klem', qty: 1 }]]);
const out = setVsSetToTsv([{ status: 'hanya_input', inKode: 'K9', inNama: 'Baru', inQty: 1, setKode: '', setNama: '', setQty: null, aksi: 'tambah' }], ctxSet).split('\n');
assert.equal(out[0].split('\t')[1], 'Kode di SET A');
assert.equal(out[1], '1\t\t\t\tHanya di SET B\tK9\tBaru\t1\tDitambahkan');
console.log('compare-core OK');
