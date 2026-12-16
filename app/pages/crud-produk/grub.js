// Grub set di Product Manager: filter + pelengkap baris. Kode & nama resmi tetap satu sumber di konversian/grub-set.js.
// Beda dengan Konversi: di sini kosong TIDAK dianggap REG, supaya data yang belum dilabeli bisa dicari.
import { GRUB_SET, normGrubSet, punyaGrubSet } from '../konversian/grub-set.js';

export const GRUB_KOSONG = '__NONE__';
export const OPSI_GRUB = [
  ...Object.entries(GRUB_SET).map(([value, g]) => ({ value, label: `${value} - ${g.nama}`, chip: value })),
  { value: GRUB_KOSONG, label: 'Belum diisi (set & unit)', chip: 'Belum diisi' },
];

export function cocokGrub(row, filt) {
  if (!punyaGrubSet(row.tipe)) return false;
  return (filt.values || [filt.value]).includes(normGrubSet(row.grub_set) || GRUB_KOSONG);
}

export function pasangGrubServer(q, filt) {
  const vals = filt.values || [filt.value];
  const kode = vals.filter((v) => v !== GRUB_KOSONG);
  const out = q.in('tipe', ['SET', 'UNIT']);
  if (!vals.includes(GRUB_KOSONG)) return out.in('grub_set', kode);
  return out.or('grub_set.is.null,grub_set.eq.' + (kode.length ? `,grub_set.in.(${kode.join(',')})` : ''));
}

/** Isi row.grub_set untuk baris yang belum membawanya (hasil RPC / view). false = gagal. */
export async function lengkapiGrub(sb, rows) {
  const need = rows.filter((r) => r.grub_set === undefined);
  for (let i = 0; i < need.length; i += 150) {
    const part = need.slice(i, i + 150);
    const { data, error } = await sb.from('produk').select('id, grub_set').in('id', part.map((r) => r.id));
    if (error) return false;
    const m = new Map((data || []).map((d) => [d.id, d.grub_set]));
    part.forEach((r) => { r.grub_set = m.get(r.id) ?? null; });
  }
  return true;
}
