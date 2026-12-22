import test from 'node:test';
import assert from 'node:assert/strict';
import { kelompokWaktu } from './riwayat-waktu.js';

const kini = new Date(2026, 11, 22, 10, 0); // Selasa
const pada = (y, m, d) => kelompokWaktu(new Date(y, m, d, 23, 30).toISOString(), kini);

test('kelompok waktu Riwayat', () => {
  assert.equal(pada(2026, 11, 22), 'Hari ini');
  assert.equal(pada(2026, 11, 21), 'Kemarin');
  assert.equal(pada(2026, 11, 20), 'Minggu lalu'); // Minggu
  assert.equal(pada(2026, 11, 14), 'Minggu lalu'); // Senin minggu lalu
  assert.equal(pada(2026, 11, 13), 'Bulan ini');
  assert.match(pada(2026, 10, 30), /2026$/);
  assert.equal(kelompokWaktu(null, kini), 'Tanpa tanggal');
  assert.equal(kelompokWaktu(new Date(2026, 11, 22).toISOString(), new Date(2026, 11, 24, 9)), 'Minggu ini');
});
