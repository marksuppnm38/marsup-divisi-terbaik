import test from 'node:test';
import assert from 'node:assert/strict';
import { kunciModel, bedaModel, pasanganLintasSumber, familyPerBrand } from './model-setara.js';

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

test('hanya pasangan KLS vs Aesculap yang muncul', () => {
  const p = (kode_asli, nama_produk) => ({ kode_asli, nama_produk, spesifikasi: null });
  const hasil = pasanganLintasSumber([
    p('11-142-15-07', 'SCISSORS, DEAVER, BL/BL, CVD., 14.5 CM'),
    p('BC464R', 'DEAVER SCISSORS CVD B/B 145MM'),
    p('15-230-01-07', '1 VOLKM. RETRACTOR SH 21.5 CM'),
    p('15-230-01-07', '1 VOLKM RETRACTOR SH 21.5 CM'),
  ]);
  assert.equal(hasil.length, 1);
  assert.equal(hasil[0].kls[0].kode_asli, '11-142-15-07');
  assert.equal(hasil[0].aesculap[0].kode_asli, 'BC464R');
});

test('family tidak pernah mencampur brand', () => {
  const model = { kunci: 'map:BC064R', peringkat: 'A', catatan: '' };
  const p = (id, brand, kode_asli) => ({ model, produk: { id, brand, kode_asli } });
  const { family, setara } = familyPerBrand([
    p(1, 'X', 'BC064R'), p(2, 'x ', '11-640-12-07'), p(3, 'Y', 'BC064R'), p(4, 'Z', '11-640-12-07'),
  ]);
  assert.deepEqual(family.map((f) => [f.brand, f.aesculap.map((a) => a.id), f.kls.map((a) => a.id)]), [['X', [1], [2]]]);
  assert.deepEqual(setara.get('11-640-12-07'), ['BC064R']);
});
