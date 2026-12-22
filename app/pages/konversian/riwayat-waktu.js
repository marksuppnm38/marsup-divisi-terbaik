// Judul kelompok waktu di daftar Riwayat. Pakai updated_at (kunci urutan daftar), jadi kelompoknya selalu berurutan.
// Minggu dimulai hari Senin.
export function kelompokWaktu(iso, kini = new Date()) {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return 'Tanpa tanggal';
  const awal = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const hariIni = awal(kini), hari = awal(d);
  const selisih = Math.round((hariIni - hari) / 86400000);
  if (selisih <= 0) return 'Hari ini';
  if (selisih === 1) return 'Kemarin';
  const sejakSenin = (hariIni.getDay() + 6) % 7;
  if (selisih <= sejakSenin) return 'Minggu ini';
  if (selisih <= sejakSenin + 7) return 'Minggu lalu';
  if (hari.getFullYear() === hariIni.getFullYear() && hari.getMonth() === hariIni.getMonth()) return 'Bulan ini';
  return hari.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}
