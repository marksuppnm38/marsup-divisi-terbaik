// Usulan pasangan Aesculap <-> KLS murni dari master kode asli (deskripsi_vendor). Tanpa DOM / database.
// Hasilnya hanya USULAN; yang menentukan setara tetap manusia.
import { understand } from '../konversian/auto-konversi/understand.js';
import { sumberKode } from './model-setara.js';

const SINONIM = [
  [/\([^)]*\)/g, ' '], [/\b\d+\s+\d+\/\d+\s*(CM|INCH|")/g, ' '], // konversi inci: "6 1/10 CM" bukan 10 cm
  [/(JAW|BLADE)\s+(DEPTH|WIDTH|LENGTH)\b.*$/, ' '], [/([A-Z])-([A-Z])/g, '$1 $2'], [/\bRETRACT\b\.?|WOUND\s*SPREADER/g, 'RETRACTOR'],
  [/NEEDLE\s*HOLDER|NADELHALTER/g, 'NEEDLE HOLDER'], [/\bSCISS(OR)?\b\.?|SCHERE\b/g, 'SCISSORS'],
  [/\b(FCPS|FCP|FORC|ZANGE)\b\.?/g, 'FORCEPS'], [/\bHDL\b\.?/g, 'HANDLE'], [/\bRETR\b\.?/g, 'RETRACTOR'],
];
const ABAIKAN = new Set(['STANDARD', 'DISSECTING', 'OPERATING', 'ST', 'PATTERN', 'PAT', 'MODEL', 'WITH', 'AND', 'FOR', 'THE', 'MM', 'CM']);
const ATR = ['orientasi', 'ujung', 'gigi', 'nomor', 'fig'];

export function urai(teks) {
  const t = SINONIM.reduce((s, [re, ganti]) => s.replace(re, ganti), String(teks || '').toUpperCase());
  const { tokens, attrs } = understand(t);
  let cm = attrs.ukuran_cm, mm = attrs.mm || [];
  if (cm == null && mm.length === 1 && mm[0] >= 80) { cm = mm[0] / 10; mm = []; } // "150 MM" = panjang 15 cm
  return { kata: [...new Set(tokens.map((w) => w.replace(/[^A-Z0-9]/g, '')).filter((w) => w.length > 1 && !ABAIKAN.has(w)))], attrs, cm, mm: mm.join('x') };
}

/** master: [{ kode_asli, deskripsi_vendor }] -> [{ kode_kls, kode_aesculap, peringkat, catatan }], satu KLS terbaik per Aesculap. */
export function cocokkan(master) {
  const sisi = { kls: [], aesculap: [] };
  for (const m of master) {
    const s = sumberKode(m.kode_asli);
    if (s && m.deskripsi_vendor) sisi[s].push({ kode: m.kode_asli.trim().toUpperCase(), ...urai(m.deskripsi_vendor) });
  }
  const indeks = new Map();
  for (const k of sisi.kls) for (const w of k.kata) (indeks.get(w) || indeks.set(w, []).get(w)).push(k);
  const bobot = (w) => Math.log(1 + sisi.kls.length / (1 + (indeks.get(w)?.length || 0)));
  const jumlah = (l) => l.reduce((n, w) => n + bobot(w), 0);

  const hasil = [];
  for (const a of sisi.aesculap) {
    let terbaik = null;
    for (const k of new Set(a.kata.flatMap((w) => indeks.get(w) || []))) {
      // atribut yang BERTENTANGAN = bukan barang sama
      if (ATR.some((x) => a.attrs[x] && k.attrs[x] && a.attrs[x] !== k.attrs[x])) continue;
      if (a.mm && k.mm && a.mm !== k.mm) continue;
      const selisih = a.cm != null && k.cm != null ? Math.abs(a.cm - k.cm) : null;
      if (selisih > 1) continue;
      const mirip = 2 * jumlah(a.kata.filter((w) => k.kata.includes(w))) / (jumlah(a.kata) + jumlah(k.kata));
      if (mirip < 0.45) continue;
      const catatan = ATR.filter((x) => !a.attrs[x] !== !k.attrs[x]).map((x) => `${x} hanya di satu sisi`);
      if (selisih === null) catatan.push('panjang tidak bisa dibandingkan');
      else if (selisih > 0) catatan.push(`selisih panjang ${+selisih.toFixed(1)} cm`);
      const nilai = mirip - (selisih || 0) * 0.1 - catatan.length * 0.03;
      if (!terbaik || nilai > terbaik.nilai) {
        const peringkat = mirip >= 0.75 && selisih !== null && selisih <= 0.5 && catatan.every((c) => c.startsWith('selisih')) ? 'A' : mirip >= 0.6 && selisih !== null ? 'B' : 'C';
        terbaik = { nilai, kode_kls: k.kode, kode_aesculap: a.kode, peringkat, catatan: catatan.join(', ') || null };
      }
    }
    if (terbaik) { const { nilai, ...r } = terbaik; hasil.push(r); }
  }
  return hasil;
}
