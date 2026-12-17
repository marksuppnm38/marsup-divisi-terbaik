import test from 'node:test';
import assert from 'node:assert/strict';
import { kunciModel, bedaModel } from './model-setara.js';

const k = (nama_produk, spesifikasi = null) => kunciModel({ nama_produk, spesifikasi }).kunci;

test('Deaver: BL/BL bengkok 14,5 dari tiga gaya penulisan', () => {
  const a = k('DEAVER SCISSORS CVD B/B 145MM', 'DEAVER, SUTURE SCISSORS, BL/BL, CVD., 14.5 CM');
  assert.equal(k('SCISSORS, DEAVER, BL/BL, CVD., 14.5 CM', 'DISSECTING SCISSORS, DEAVER, BL/BL, CVD., 14.5 CM'), a);
  assert.equal(k('DEAVER SURGICAL SCISSORS, CURVED, STANDARD, BLUNT/BLUNT, 145 MM (5 3/4INCHI)'), a);
});

test('Deaver: S/B = PD/BL = SHARP/BLUNT', () => {
  const a = k('DEAVER SCISSORS CVD S/B 145MM', 'DEAVER SURGICAL SCISSORS, CURVED, STANDARD, SHARP/BLUNT, 145.00 MM (5 3/10 CM)');
  assert.equal(k('SCISSORS, DEAVER, PD/BL, CVD., 14.5 CM', 'DEAVER, DISSECTING SCISSORS, POINTED DULL SH/BL, CVD., 14.5 CM'), a);
  assert.equal(k('SCISSORS, DEAVER, PD/BL, CVD., 14.5 CM'), a);
  assert.notEqual(k('SCISSORS, DEAVER, PD/BL, STR., 14.5 CM'), a);
});

test('ukuran beda tidak digabung; nama vs spesifikasi bentrok tidak diberi kunci', () => {
  assert.notEqual(k('DEAVER OPERATING SCISSORSM STR SH/BL 14CM'), k('SCISSORS, DEAVER, PD/BL, STR., 14.5 CM'));
  assert.equal(k('ABDOMINAL RETRACTOR, COLLIN-BABY, 20 CM', 'COLLIN-BABY, ABDOMINAL RETRACTOR, 29 CM'), null);
});

test('peringatan model: ukuran beda ditandai, gaya tulis beda tidak', () => {
  const p = (nama_produk) => ({ nama_produk, spesifikasi: null });
  assert.deepEqual(bedaModel([p('DEAVER SCISSORS CVD B/B 145MM'), p('SCISSORS, DEAVER, BL/BL, CVD., 14.5 CM')]), []);
  assert.deepEqual(bedaModel([p('RETRACTOR BALFOUR 20 CM'), p('RETRACTOR BALFOUR 24 CM')]), ['ukuran']);
});
