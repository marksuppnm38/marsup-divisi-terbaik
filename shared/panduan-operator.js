// Isi tab "Cara mencari" di cheat sheet (tombol ?, halaman Konversian). Murni data, tanpa DOM.
// Dirender oleh shared/shortcuts.js. `jawab` = nama produk yang SEBENARNYA keluar untuk ketikan itu pada data contoh
// (shared/panduan-operator.fixture.mjs); panduan-operator.test.mjs menjalankan tiap ketikan dan memastikan `jawab`
// cocok, jadi kalau perilaku operator berubah, tes ini gagal dan contoh di sini harus ikut diperbarui.

export const PANDUAN_CARI = {
  tab: 'Cara mencari',
  judul: 'Cara mencari di kolom Cari Produk',
  intro: 'Ketik langsung di kolom pencarian. Contoh hasil di bawah memakai data contoh; hasil aslimu mengikuti katalog.',
  groups: [
    {
      judul: '1. Gabungkan kata',
      rows: [
        {
          ketik: 'mayor vaginal',
          arti: 'Semua kata harus ada. Cukup dipisah spasi.',
          jawab: ['MAYOR VAGINAL S.', 'MAYOR VAGINAL S. 3', 'MAYOR VAGINAL S. 4', 'MAYOR VAGINAL S. 2']
        },
        {
          ketik: 'basic mayor pediatric | ibs',
          arti: 'Salah satu dari dua kata (ATAU) pakai |. Tanda | hanya mengikat kata di kiri dan kanannya, jadi ini berarti: basic DAN mayor DAN (pediatric ATAU ibs).',
          jawab: ['BASIC MAYOR PEDIATRIC S.', 'BASIC MAYOR IBS S.']
        },
        {
          ketik: 'skylar mayor -timbal',
          arti: 'Buang yang memuat kata itu: tulis - menempel di depan kata. Hati-hati, “NON TIMBAL” ikut terbuang karena memuat kata timbal.',
          jawab: ['SKYLAR MOT STANDARD MAYOR--M', 'SKYLAR MOT OK MAYOR--M']
        },
        {
          ketik: '"basic mayor"',
          arti: 'Pakai tanda kutip kalau kata harus berurutan persis. Tanpa kutip, “MAYOR BASIC INST S. 2” ikut muncul.',
          jawab: ['BASIC MAYOR PEDIATRIC S.', 'BASIC MAYOR IBS S.', 'BASIC MAYOR AS.']
        }
      ]
    },
    {
      judul: '2. Cari di satu kolom saja',
      rows: [
        {
          ketik: 'kode:AD999',
          arti: 'Hanya mencari di kolom kode. Kolom lain: nama: (nama produk) dan spek: (spesifikasi).',
          jawab: ['BASIC MAYOR AS.']
        }
      ]
    },
    {
      judul: '3. Cari SET lewat isinya (diset:)',
      rows: [
        {
          ketik: 'diset:metzenbaum',
          arti: 'SET mana saja yang di dalamnya ada produk “metzenbaum”. Boleh nama atau kode produk isinya.',
          jawab: ['BASIC MAYOR PEDIATRIC S.', 'BASIC MAYOR IBS S.', 'MAYOR S.', 'MAYOR VAGINAL S.']
        },
        {
          ketik: 'diset:RBB-GUN-M01 diset:RBB-PIN-P01',
          arti: 'SET yang di dalamnya ada dua-duanya sekaligus.',
          jawab: ['BASIC MAYOR PEDIATRIC S.']
        },
        {
          ketik: 'diset:metzenbaum -diset:pediatric',
          arti: 'Di dalamnya ada metzenbaum, tapi tidak ada pediatric.',
          jawab: ['BASIC MAYOR IBS S.', 'MAYOR S.', 'MAYOR VAGINAL S.']
        },
        {
          ketik: 'basic mayor -diset:pediatric',
          arti: 'SET “basic mayor” yang di dalamnya TIDAK ada pediatric. Kata biasa menyaring nama/kode SET-nya.',
          jawab: ['BASIC MAYOR IBS S.', 'BASIC MAYOR AS.', 'MAYOR BASIC INST S. 2']
        }
      ]
    }
  ],
  tips: [
    'Kata dicocokkan dari awal kata: “vagin” menemukan “VAGINAL”. Kata 1 huruf diabaikan.',
    'Kode produk (RB999-KE921-B99-U02) dan ukuran inci (6") aman: tanda - di tengah kode dan kutip di ujung ukuran tidak dianggap operator.',
    'diset: memakai maksimal 25 produk teratas yang cocok. Kalau kena batas, ada catatan di baris jumlah hasil. Tulis kode produk lengkap supaya tepat satu.',
    'diset:clipboard menampilkan SET yang isinya paling mirip dengan Clipboard, urut persen kemiripan.',
    '-diset: tidak bisa dipakai sendirian. Tambahkan satu kata, mis. set -diset:pediatric.',
    'Label “Memuat ×N” di kartu SET = jumlah (qty) produk itu di dalam set.',
    'Saat operator dipakai, hasilnya ketat: koreksi typo dan Dictionary tidak ikut. Terjemahan pencarian tampil di baris jumlah hasil.'
  ]
};
