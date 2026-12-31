// shared/pesan-error.js
// Pesan error untuk ditampilkan ke pengguna. Detail teknis masuk console.
export function pesanError(err) {
  const asli = String((err && err.message) || err || '');
  console.error(err);
  // Didahulukan: statement timeout = query kelamaan di database, bukan masalah internet.
  if (/statement timeout/i.test(asli)) return 'Server terlalu lama memproses. Persempit pencarian atau coba lagi.';
  if (/failed to fetch|networkerror|load failed|timeout/i.test(asli)) return 'Koneksi bermasalah. Periksa internet, lalu coba lagi.';
  if (/row-level security|permission denied|jwt/i.test(asli)) return 'Akses ditolak. Coba masuk ulang, atau hubungi admin.';
  return asli || 'Terjadi kesalahan. Coba lagi.';
}
