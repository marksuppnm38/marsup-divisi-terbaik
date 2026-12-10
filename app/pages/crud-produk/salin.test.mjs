import test from 'node:test';
import assert from 'node:assert/strict';
import { teksSumber, bisaDisalin, angkaPolos, pesanTersalin } from './salin.js';

test('teksSumber: input/textarea/output memakai value, dipangkas', () => {
  assert.equal(teksSumber({ tagName: 'INPUT', value: '  MALLET 175 GR  ' }), 'MALLET 175 GR');
  assert.equal(teksSumber({ tagName: 'OUTPUT', value: '11303420309' }), '11303420309');
  assert.equal(teksSumber({ tagName: 'TEXTAREA', value: '' }), '');
  assert.equal(teksSumber(null), '');
});

test('teksSumber: select disalin sebagai teks pilihan, kosong kalau tidak ada pilihan', () => {
  assert.equal(teksSumber({ tagName: 'SELECT', value: 'ROBUST', selectedOptions: [{ textContent: ' ROBUST ' }] }), 'ROBUST');
  assert.equal(teksSumber({ tagName: 'SELECT', value: '', selectedOptions: [{ textContent: 'Tanpa brand' }] }), '');
});

test('bisaDisalin: kosong dan placeholder tidak disalin', () => {
  for (const k of ['', '  ', '\u2014', '-', null, undefined]) assert.equal(bisaDisalin(k), false, String(k));
  for (const k of ['0', '23-224-18-07', 'Bone surgery']) assert.equal(bisaDisalin(k), true, k);
});

test('angkaPolos: tanpa titik ribuan, angka tidak valid jadi kosong', () => {
  assert.equal(angkaPolos(1665000), '1665000');
  assert.equal(angkaPolos('1500000.00'), '1500000');
  assert.equal(angkaPolos('1234.5'), '1234.5');
  assert.equal(angkaPolos('abc'), '');
  assert.equal(angkaPolos(null), '0'); // Number(null) = 0; baris harga selalu punya angka, jadi tidak pernah null di pemakaian nyata
});

test('pesanTersalin: tanpa label = pesan kode lama, dengan label = judul + cuplikan', () => {
  assert.deepEqual(pesanTersalin('', 'RB23-KE224-B018-U07'), { judul: 'Kode RB23-KE224-B018-U07 disalin', detail: '' });
  assert.deepEqual(pesanTersalin('Nama produk', 'MALLET'), { judul: 'Nama produk disalin', detail: 'MALLET' });
  const p = pesanTersalin('Spesifikasi', 'x'.repeat(100), 10);
  assert.equal(p.detail, 'xxxxxxxxx\u2026');
});
