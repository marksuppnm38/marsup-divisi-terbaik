// spek-maker/lampiran-batch.js -- logika murni Lampiran Set untuk jumlah set berapa pun.
//
// Tanpa DOM dan tanpa jaringan, supaya bisa dites di node (lampiran-batch.test.mjs).
// Dipakai lampiran-ui.js. Prinsipnya: TIDAK ADA batas jumlah kode. Yang dibatasi
// hanya resource per langkah (ukuran request, paralelisme, memori gambar, ukuran ZIP),
// dan semuanya dipecah otomatis di belakang layar.

// Kode satu per baris / spasi / koma / titik koma. Duplikat dibuang tanpa peduli
// huruf besar-kecil. Header kolom "KODE" ikut ke-paste dari Excel -> diabaikan.
export function parseKode(raw) {
  const seen = new Set();
  const out = [];
  for (const c of String(raw == null ? '' : raw).split(/[\s,;]+/)) {
    const code = c.trim();
    const k = code.toUpperCase();
    if (!code || k === 'KODE' || seen.has(k)) continue;
    seen.add(k);
    out.push(code);
  }
  return out;
}

export function chunk(arr, n) {
  const size = Math.max(1, Math.floor(n) || 1);
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// Jalankan fn untuk tiap elemen dengan paling banyak n yang berjalan bersamaan.
export async function pool(list, n, fn, shouldStop) {
  let i = 0;
  const worker = async () => {
    while (i < list.length && !(shouldStop && shouldStop())) await fn(list[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, n), list.length) }, worker));
}

// Ambil SEMUA baris sebuah query, halaman demi halaman.
// Berhenti saat halaman kosong (bukan saat halaman < limit): Supabase memotong hasil di
// "max rows" server (bawaan 1000) walau limit diminta lebih besar, jadi limit=5000 diam-diam
// kehilangan baris. Offset maju sebanyak baris yang benar-benar diterima.
export async function fetchAllPages(fetchPage, pageSize = 1000, maxPages = 5000) {
  const out = [];
  let offset = 0;
  for (let p = 0; p < maxPages; p++) {
    const rows = await fetchPage(offset, pageSize);
    if (!rows || !rows.length) return out;
    for (const r of rows) out.push(r);
    offset += rows.length;
  }
  throw new Error('Data terlalu banyak (melewati batas pengaman halaman)');
}

// Cache gambar dengan batas memori (LRU). Isi yang paling lama tak dipakai dibuang kalau
// total melewati maxBytes. Gambar yang sama dipakai banyak set (instrumen yang sama),
// jadi cukup diunduh sekali.
export class ImageCache {
  constructor(maxBytes = 200 * 1024 * 1024) {
    this.max = maxBytes;
    this.bytes = 0;
    this.map = new Map();
  }
  static sizeOf(img) { return img && img.dataUrl ? img.dataUrl.length : 0; }
  get size() { return this.map.size; }
  has(key) { return this.map.has(key); }
  get(key) {
    if (!this.map.has(key)) return undefined;
    const v = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, v);
    return v;
  }
  set(key, img) {
    if (this.map.has(key)) { this.bytes -= ImageCache.sizeOf(this.map.get(key)); this.map.delete(key); }
    this.map.set(key, img);
    this.bytes += ImageCache.sizeOf(img);
    while (this.bytes > this.max && this.map.size > 1) {
      const oldest = this.map.keys().next().value;
      this.bytes -= ImageCache.sizeOf(this.map.get(oldest));
      this.map.delete(oldest);
    }
  }
  clear() { this.map.clear(); this.bytes = 0; }
}

// ZIP yang sudah terlalu besar dikirim dulu sebagai "bagian" sebelum file berikutnya masuk.
export const perluFlush = (sudahByte, berikutByte, maxByte) => sudahByte > 0 && sudahByte + berikutByte > maxByte;

// Nama file unik di dalam satu ZIP. variant(n) membuat nama alternatif ke-n (n >= 2).
export function uniqueName(used, name, variant) {
  let out = name;
  for (let n = 2; used.has(out); n++) out = variant(n);
  used.add(out);
  return out;
}

// Teks _LAPORAN.txt di dalam ZIP: ringkasan + daftar set yang perlu perhatian,
// supaya 80 set tidak perlu dibuka satu-satu untuk tahu mana yang bermasalah.
// rows: [{ kode, status: 'ok'|'peringatan'|'dilewati'|'gagal'|'belum', catatan }]
export function buildLaporan(rows, { stamp = '', dibatalkan = false } = {}) {
  const count = (s) => rows.filter((r) => r.status === s).length;
  const lines = [];
  lines.push(`LAPORAN LAMPIRAN SET${stamp ? ' · ' + stamp : ''}`);
  lines.push('');
  lines.push(`Total kode      : ${rows.length}`);
  lines.push(`Siap            : ${count('ok')}`);
  lines.push(`Ada peringatan  : ${count('peringatan')}`);
  lines.push(`Dilewati        : ${count('dilewati')}`);
  lines.push(`Gagal dibuat    : ${count('gagal')}`);
  if (dibatalkan) lines.push(`Belum dibuat    : ${count('belum')} (proses dibatalkan)`);
  const label = { peringatan: 'PERINGATAN', dilewati: 'DILEWATI', gagal: 'GAGAL', belum: 'BELUM DIBUAT' };
  for (const st of ['gagal', 'dilewati', 'peringatan', 'belum']) {
    const list = rows.filter((r) => r.status === st);
    if (!list.length) continue;
    lines.push('');
    lines.push(`${label[st]} (${list.length})`);
    for (const r of list) lines.push(`- ${r.kode}${r.catatan ? ' : ' + r.catatan : ''}`);
  }
  return lines.join('\n') + '\n';
}

// Nama file lampiran: "ROBUST <judul set>.pdf", mis. "ROBUST MAYOR S.pdf" (ADLER: "ADLER MINOR S.pdf").
// Spasi dipertahankan; hanya karakter terlarang di nama file (\\ / : * ? " < > | dan
// karakter kontrol) yang dibuang, plus titik/spasi di ujung (ditolak Windows). n >= 2 untuk kembar.
export function namaFileLampiran(brand, judul, kode, n = 1) {
  const awal = brand === 'adler' ? 'ADLER' : 'ROBUST';
  const clean = (s) => String(s || '')
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  let isi = clean(judul) || clean(kode) || 'lampiran set';
  isi = isi.replace(new RegExp('^' + awal + '\\s+', 'i'), '').slice(0, 150).replace(/[\s.]+$/, '');
  return `${awal} ${isi}${n > 1 ? ` (${n})` : ''}.pdf`;
}
