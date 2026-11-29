// Data contoh + simulator pencarian kecil, HANYA untuk tes yang memastikan contoh di cheat sheet
// ("Cara mencari", lihat panduan-operator.js) memang menghasilkan apa yang tertulis.
// Simulator ini PERKIRAAN dari search_produk_operator (cocok per awalan kata, frasa = kata berurutan);
// bukan database asli — contoh tetap perlu dicoba sekali di katalog sungguhan kalau katalognya berubah.
import { bacaKetikan } from '../app/pages/konversian/search-operator.js';

const S = 'SET', U = 'UNIT', I = 'INSTRUMENT';
export const KATALOG = [
  ['RB999-KE921-B99-U301', 'BASIC MAYOR PEDIATRIC S.', S],
  ['RB999-KE921-B99-U517', 'BASIC MAYOR IBS S.', S],
  ['RB999-KE921-B99-U02', 'MAYOR S.', S],
  ['AD-MOT-MAYOR', 'ADLER MAYOR STANDARD DENGAN TIMBAL', U],
  ['RB999-KE921-B99-U23', 'MAYOR VAGINAL S.', S],
  ['MOT-011--M', 'SKYLAR MOT STANDARD MAYOR--M', U],
  ['MOT-016--M', 'SKYLAR MOT OK MAYOR--M', U],
  ['MOT-019--M', 'SKYLAR MOT MAYOR NON TIMBAL--M', U],
  ['MOT-021--M', 'SKYLAR MOT MAYOR DENGAN TIMBAL--M', U],
  ['MOT-023--M', 'SKYLAR MOT MAYOR TIMBAL--M', U],
  ['AD999-KE921-B099-U73', 'BASIC MAYOR AS.', S],
  ['RB999-KE921-B99-U376', 'MAYOR S. 8', S],
  ['RB999-KE921-B99-U451', 'MAYOR S. 9', S],
  ['RB999-KE921-B99-U453', 'MAYOR S. 10', S],
  ['RB999-KE921-B99-U470', 'MAYOR VAGINAL S. 3', S],
  ['RB999-KE921-B99-U506', 'MAYOR INST S. 2', S],
  ['RB999-KE921-B99-U541', 'MAYOR VAGINAL S. 4', S],
  ['RB999-KE921-B99-U69', 'MAYOR S. 3', S],
  ['RB999-KE921-B99-U699', 'MAYOR BASIC INST S. 2', S],
  ['RB999-KE921-B99-U91', 'MAYOR VAGINAL S. 2', S],
  // isi set (dummy)
  ['RBB-GUN-M01', 'METZENBAUM SCISSORS, CURVED, 200 MM', I],
  ['RBB-GUN-M02', 'MAYO SCISSORS, STRAIGHT, 170 MM', I],
  ['RBB-PIN-P01', 'PINSET ANATOMIS PEDIATRIC, 130 MM', I]
].map(([kode_produk, nama_produk, tipe], i) => ({ id: i + 1, kode_produk, nama_produk, tipe }));

// kode set -> kode item di dalamnya (qty 1 semua)
const ISI = {
  'RB999-KE921-B99-U301': ['RBB-GUN-M01', 'RBB-GUN-M02', 'RBB-PIN-P01'],
  'RB999-KE921-B99-U517': ['RBB-GUN-M01', 'RBB-GUN-M02'],
  'RB999-KE921-B99-U02': ['RBB-GUN-M01', 'RBB-GUN-M02'],
  'RB999-KE921-B99-U23': ['RBB-GUN-M01'],
  'AD999-KE921-B099-U73': ['RBB-GUN-M02'],
  'RB999-KE921-B99-U699': ['RBB-GUN-M02']
};
const idDari = (kode) => KATALOG.find(p => p.kode_produk === kode).id;
export const LINKS = Object.entries(ISI).flatMap(([set, items]) => items.map(it => ({ set_id: idDari(set), produk_id: idDari(it), qty: 1 })));

const kata = (t) => String(t).toLowerCase().replace(/[-_()/.,&|!:'\\<>*"]/g, ' ').split(/\s+/).filter(Boolean);
function cocokUnit(tokens, u) {
  const w = String(u.w).trim();
  const q = kata(w);
  if (!q.length) return false;
  if (/\s/.test(w)) { // frasa: kata berurutan
    for (let i = 0; i + q.length <= tokens.length; i++) if (q.every((k, j) => tokens[i + j].startsWith(k))) return true;
    return false;
  }
  return q.every(k => tokens.some(t => t.startsWith(k))); // satu kata / kode: tiap bagian cocok awalan
}
export function cocokProduk(p, { must, not }) {
  const tok = (c) => kata(c === 'A' ? p.kode_produk : c === 'B' ? p.nama_produk : `${p.kode_produk} ${p.nama_produk}`);
  const ok = (u) => cocokUnit(tok(u.c), u);
  return must.every(k => k.some(ok)) && !not.some(ok);
}

export const rpc = async (fn, { p_query, p_tipe }) => ({
  data: KATALOG.filter(p => (!p_tipe || p.tipe === p_tipe) && cocokProduk(p, p_query)), error: null
});
export const rest = async (path) => {
  const [tabel, qs] = path.split('?');
  const daftar = (key) => { const m = new RegExp(`${key}=in\\.\\((.*?)\\)(&|$)`).exec(qs); return m ? m[1].split(',').map(v => v.replace(/"/g, '')) : []; };
  if (tabel === 'produk' && qs.startsWith('kode_produk=in')) return KATALOG.filter(p => daftar('kode_produk').includes(p.kode_produk)).map(({ id, kode_produk }) => ({ id, kode_produk }));
  if (tabel === 'produk' && qs.startsWith('id=in')) return KATALOG.filter(p => daftar('id').includes(String(p.id))).map(({ id, kode_produk }) => ({ id, kode_produk }));
  if (tabel === 'produk_set_item') return LINKS.filter(l => daftar('produk_id').includes(String(l.produk_id)));
  throw new Error('path tak dikenal: ' + path);
};

// Jalankan ketikan persis seperti search.js: bacaKetikan -> (diset ? cariSetMemuat : search_produk_operator)
export async function jalankan(ketik, cariSetMemuat) {
  const op = bacaKetikan(ketik);
  if (!op.valid) return null;
  if (op.diset.length || op.notDiset.length) return (await cariSetMemuat(op, { rpc, rest })).data.map(r => r.nama_produk);
  return (await rpc('search_produk_operator', { p_query: op.json, p_tipe: null })).data.map(r => r.nama_produk);
}
