import assert from 'node:assert/strict';
import { bangunBaris, hitungDraft, ringkasDraft, toTsv, toHtml, draftToTsv } from './set-banding-logic.js';

const clip = new Map([['A-1-1', { nama: 'Pean 14', qty: 2 }], ['B-2-2', { nama: 'Gunting', qty: 1 }], ['C-3-3', { nama: 'Klem baru', qty: 3 }]]);
const rpc = [
  { status: 'hanya_set', set_kode: 'S-9-9', set_nama: 'Tambahan', set_qty: 1 },
  { status: 'hanya_input', input_kode: 'C-3-3', input_nama: 'Klem baru' },
  { status: 'persis', input_kode: 'A-1-1', set_kode: 'A-1-1', set_nama: 'Pean 14', set_qty: 2 },
  { status: 'substitusi', input_kode: 'B-2-2', set_kode: 'B-2-9', set_nama: 'Gunting 15', set_qty: 1, selisih_mm: 10 }
];
const rows = bangunBaris(rpc, clip);
assert.deepEqual(rows.map(r => r.inKode), ['A-1-1', 'B-2-2', 'C-3-3', ''], 'urut sesuai clipboard, hanya_set di akhir');
// default = SET induk apa adanya
assert.deepEqual(hitungDraft(rows).map(i => i.kode).sort(), ['A-1-1', 'B-2-9', 'S-9-9']);
// ganti substitusi, tambah item baru, buang tambahan
rows.find(r => r.status === 'substitusi').aksi = 'ganti';
rows.find(r => r.status === 'hanya_input').aksi = 'tambah';
rows.find(r => r.status === 'hanya_set').aksi = 'buang';
const d = hitungDraft(rows);
assert.deepEqual(d.map(i => [i.kode, i.qty]).sort(), [['A-1-1', 2], ['B-2-2', 1], ['C-3-3', 3]]);
assert.deepEqual(ringkasDraft(rows), { tambah: 1, ganti: 1, buang: 1 });
assert.equal(draftToTsv(d).split('\n').length, 3);
assert.ok(toTsv(rows).split('\n')[0].startsWith('No\tKode permintaan'));
assert.ok(toHtml(rows).includes('<table') && !toHtml([{ ...rows[0], inNama: '<b>x' }]).includes('<b>x'));
// kode sama dari dua sumber digabung
assert.equal(hitungDraft([{ aksi: 'tambah', inKode: 'Z', inQty: 2 }, { aksi: 'tetap', setKode: 'Z', setQty: 1 }])[0].qty, 3);
console.log('set-banding-logic: OK');
