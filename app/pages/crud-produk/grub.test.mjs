import test from 'node:test';
import assert from 'node:assert/strict';
import { cocokGrub, GRUB_KOSONG } from './grub.js';

test('filter grub: hanya set/unit, kosong tidak dianggap REG', () => {
  const reg = { dim: 'grub', values: ['REG'] }, kosong = { dim: 'grub', values: [GRUB_KOSONG] };
  assert.equal(cocokGrub({ tipe: 'SET', grub_set: 'reg ' }, reg), true);
  assert.equal(cocokGrub({ tipe: 'UNIT', grub_set: null }, reg), false);
  assert.equal(cocokGrub({ tipe: 'UNIT', grub_set: null }, kosong), true);
  assert.equal(cocokGrub({ tipe: 'INSTRUMENT' }, kosong), false);
});
