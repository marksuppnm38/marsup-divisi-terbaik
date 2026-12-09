import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCodes } from './resolve-codes.js';

function fakes(files, produk = {}) {
  const calls = { lookup: 0, sign: 0, search: 0 };
  return {
    calls,
    index: new Map(),
    lookupProduk: async () => { calls.lookup++; return new Map(Object.entries(produk)); },
    signPaths: async (paths) => { calls.sign++; return new Map(paths.map((p) => [p, files.includes(p) ? 'url' : ''])); },
    searchName: async (t) => { calls.search++; return files.filter((f) => f.toLowerCase().startsWith(t.toLowerCase())); },
  };
}

test('kode produk -> kode_asli: satu lookup + satu sign, tanpa search', async () => {
  const f = fakes(['ASLI-1.png'], { 'RB-1': { kode_produk: 'RB-1', kode_asli: 'ASLI-1' } });
  const r = await resolveCodes({ lines: ['rb-1'], ...f });
  assert.equal(r.byLine.get('rb-1'), 'ASLI-1');
  assert.equal(r.labels.get('ASLI-1'), 'RB-1');
  assert.deepEqual(f.calls, { lookup: 1, sign: 1, search: 0 });
});

test('beda huruf besar/kecil jatuh ke search; kode ngawur = notFound', async () => {
  const f = fakes(['Abc-x.png']);
  const r = await resolveCodes({ lines: ['abc-X', 'nihil'], ...f });
  assert.equal(r.byLine.get('abc-X'), 'Abc-x');
  assert.deepEqual(r.notFound, ['nihil']);
});

test('indeks sudah ada: tanpa request', async () => {
  const f = fakes([]);
  f.index.set('a1', { id: 'A1' });
  const r = await resolveCodes({ lines: ['A1'], ...f });
  assert.equal(r.byLine.get('A1'), 'A1');
  assert.deepEqual(f.calls, { lookup: 0, sign: 0, search: 0 });
});

test('DB gagal: nama file tetap ketemu, error dilaporkan', async () => {
  const f = fakes(['A1.png']);
  f.lookupProduk = async () => { throw new Error('db'); };
  const r = await resolveCodes({ lines: ['A1'], ...f });
  assert.equal(r.byLine.get('A1'), 'A1');
  assert.equal(r.dbError.message, 'db');
});
