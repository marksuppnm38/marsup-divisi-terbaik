// Editor summary SPH (dialog). Bekerja pada salinan; baru diterapkan saat "Simpan summary".
import { susunSummary } from './summary-logic.js';

const RUANG = ['Kamar Operasi (IBS)', 'ICU', 'NICU', 'IGD', 'Ruang Bersalin (VK)', 'CSSD', 'Rawat Inap', 'Poli Bedah', 'Poli Gigi', 'Poli THT', 'Poli Mata', 'Poli Kandungan'];

const el = (tag, props = {}, ...anak) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...anak.filter(Boolean));
  return n;
};

export function bukaEditorSummary({ bagian, state, hargaKey, rupiah, saranJudul = [], toast, onSimpan }) {
  let draf = structuredClone(state || {});
  draf.aktif = state?.aktif ?? true;
  draf.baris ||= {};
  let kotor = false, seret = null, model;
  const hitung = () => (model = susunSummary(bagian, draf, hargaKey));
  // Urutan & kelompok yang sedang tampil dibekukan ke draf sebelum diubah.
  const bekukan = () => { draf.kelompok = model.kelompok.map((k) => ({ id: k.id, judul: k.judul })); };
  const atur = (key, nilai) => { draf.baris[key] = { ...draf.baris[key], ...nilai }; kotor = true; };

  const total = el('strong', { className: 'se-total' });
  const isi = el('div', { className: 'se-isi' });
  const dlg = el('dialog', { className: 'gs-dialog se-dialog' });

  function angkaUlang() {
    hitung();
    total.textContent = `Total ${rupiah(model.total)}`;
    for (const k of model.kelompok) {
      const s = isi.querySelector(`[data-sub="${CSS.escape(k.id)}"]`);
      if (s) s.textContent = rupiah(k.subtotal);
      for (const r of k.rows) {
        const t = isi.querySelector(`[data-total="${CSS.escape(r.key)}"]`);
        if (t) t.textContent = rupiah(r.total);
      }
    }
  }

  // Taruh baris di kelompok tujuan, sebelum baris `sebelum` (null = paling bawah).
  function pindah(key, kelId, sebelum) {
    const semua = model.kelompok.flatMap((k) => k.rows);
    const tujuan = model.kelompok.find((k) => k.id === kelId).rows.map((r) => r.key).filter((x) => x !== key);
    const pos = sebelum ? tujuan.indexOf(sebelum) : -1;
    tujuan.splice(pos < 0 ? tujuan.length : pos, 0, key);
    bekukan();
    semua.forEach((r, n) => atur(r.key, { urut: n }));
    atur(key, { kel: kelId });
    tujuan.forEach((x, n) => atur(x, { urut: n }));
    render();
  }

  const tombol = (teks, label, onclick, disabled = false) => {
    const b = el('button', { type: 'button', className: 'gs-btn se-ikon', textContent: teks, title: label, onclick, disabled });
    b.setAttribute('aria-label', label);
    return b;
  };
  const input = (props, label, tag = 'input') => { const n = el(tag, props); n.setAttribute('aria-label', label); return n; };

  // Isian kebutuhan hanya muncul kalau kolomnya dicetak. Kosong = kembali mengikuti Permintaan RS.
  function isianButuh(r) {
    if (!draf.kebutuhan) return null;
    const t = input({ value: r.butuh, rows: Math.max(1, r.butuh.split('\n').length), className: 'se-butuh', placeholder: 'Belum tersambung ke kebutuhan RS. Boleh diisi manual.',
      onchange: (e) => { const v = e.target.value.trim(); atur(r.key, { butuh: v === r.butuhAuto ? '' : v }); render(); } }, `Kebutuhan RS untuk ${r.kode}`, 'textarea');
    return el('label', {}, el('small', { textContent: 'Kebutuhan RS' }), t);
  }

  function baris(k, r, n) {
    const ubahAngka = (bidang) => (e) => { atur(r.key, { [bidang]: e.target.value === '' ? null : Number(e.target.value) }); angkaUlang(); };
    const pilih = el('select', { onchange: (e) => pindah(r.key, e.target.value, null) },
      ...model.kelompok.map((x) => new Option(x.judul || x.judulAwal, x.id, false, x.id === k.id)));
    pilih.setAttribute('aria-label', `Pindahkan ${r.kode} ke kelompok`);
    const pegang = el('span', { className: 'se-pegang', textContent: '⠿', title: 'Seret untuk memindahkan', draggable: true });
    const li = el('li', { className: `se-baris${r.sembunyi ? ' se-sembunyi' : ''}` },
      pegang,
      input({ type: 'checkbox', checked: !r.sembunyi, title: 'Cetak baris ini', onchange: (e) => { atur(r.key, { sembunyi: !e.target.checked }); li.classList.toggle('se-sembunyi', !e.target.checked); angkaUlang(); } }, `Cetak ${r.kode}`),
      el('div', { className: 'se-nama' }, el('small', { title: model.asal[r.sid] ? `Sumber: ${model.asal[r.sid]}` : '' }, r.kode,
        // Baris yang sudah dipindah ke kelompok lain tetap menyebut sumber asalnya.
        String(r.sid) !== String(k.id) && model.asal[r.sid] ? el('span', { className: 'se-dari', textContent: `dari ${model.asal[r.sid]}` }) : null),
        input({ type: 'text', value: r.nama, onchange: (e) => atur(r.key, { nama: e.target.value }) }, `Deskripsi ${r.kode}`), isianButuh(r)),
      input({ type: 'number', min: 1, value: r.qty, className: 'se-qty', title: `Qty asal ${r.asli.qty}`, oninput: ubahAngka('qty') }, `Qty ${r.kode}`),
      input({ type: 'number', min: 0, value: r.harga, className: 'se-harga', title: `Harga asal ${rupiah(r.asli.harga)}`, oninput: ubahAngka('harga') }, `Harga satuan ${r.kode}`),
      el('output', { className: 'se-jml', textContent: rupiah(r.total) }),
      pilih,
      el('span', { className: 'se-aksi' },
        tombol('↑', 'Naikkan', () => pindah(r.key, k.id, k.rows[n - 1].key), n === 0),
        tombol('↓', 'Turunkan', () => pindah(r.key, k.id, k.rows[n + 2]?.key || null), n === k.rows.length - 1),
        tombol('↺', 'Kembalikan nama, qty, dan harga asal', () => { atur(r.key, { nama: '', qty: null, harga: null, butuh: '', sembunyi: false }); render(); })));
    li.querySelector('output').dataset.total = r.key;
    pegang.ondragstart = (e) => { seret = r.key; e.dataTransfer.setData('text/plain', r.key); e.dataTransfer.setDragImage(li, 10, 10); };
    pegang.ondragend = () => { seret = null; };
    li.ondragover = (e) => { if (seret) e.preventDefault(); };
    li.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); if (seret && seret !== r.key) pindah(seret, k.id, r.key); };
    return li;
  }

  function geser(i, arah) {
    bekukan();
    const d = draf.kelompok;
    [d[i], d[i + arah]] = [d[i + arah], d[i]];
    kotor = true; render();
  }

  function kelompok(k, i) {
    const judul = input({ type: 'text', value: k.judul, placeholder: k.judulAwal, title: 'Kosongkan untuk memakai nama sumber (tercetak di SPH)', maxLength: 60, className: 'se-judul',
      onchange: (e) => { bekukan(); draf.kelompok[i].judul = e.target.value.trim(); kotor = true; render(); } }, 'Judul kelompok');
    judul.setAttribute('list', 'se-ruang');
    const sub = el('strong', { textContent: rupiah(k.subtotal) });
    sub.dataset.sub = k.id;
    // Kepala kelompok menempel di atas saat daftar di-scroll, jadi selalu jelas baris yang sedang dilihat milik ruang mana.
    const ket = k.sumber ? `Sumber: ${k.sumber} · ${k.rows.length} produk` : (k.rows.length ? `Kelompok buatan sendiri · ${k.rows.length} produk` : '');
    const sec = el('section', { className: 'se-kel' },
      el('div', { className: 'se-kel-kepala' },
        el('header', {}, judul, sub,
          tombol('↑', 'Naikkan kelompok', () => geser(i, -1), i === 0),
          tombol('↓', 'Turunkan kelompok', () => geser(i, 1), i === model.kelompok.length - 1),
          k.rows.length ? null : tombol('✕', 'Hapus kelompok kosong', () => { bekukan(); draf.kelompok.splice(i, 1); kotor = true; render(); })),
        ket ? el('small', { className: 'se-sumber', textContent: ket }) : null),
      el('ul', {}, ...k.rows.map((r, n) => baris(k, r, n))),
      k.rows.length ? null : el('p', { textContent: 'Kosong, tidak dicetak. Seret produk ke sini atau pilih kelompok ini di baris produk.' }));
    sec.ondragover = (e) => { if (seret) e.preventDefault(); };
    sec.ondrop = (e) => { e.preventDefault(); if (seret) pindah(seret, k.id, null); };
    return sec;
  }

  function render() {
    const posisi = isi.scrollTop;
    hitung();
    isi.replaceChildren(...model.kelompok.map(kelompok));
    isi.scrollTop = posisi;
    angkaUlang();
  }

  const opsi = (bidang, teks, nilai) => el('label', {},
    el('input', { type: 'checkbox', checked: nilai, onchange: (e) => { draf[bidang] = e.target.checked; kotor = true; if (bidang === 'kebutuhan') render(); } }), teks);

  dlg.append(
    el('div', { className: 'se-kepala' }, el('h3', { textContent: 'Editor summary' }), total),
    el('div', { className: 'se-opsi' },
      opsi('aktif', 'Summary per kelompok', draf.aktif),
      opsi('subtotal', 'Subtotal tiap kelompok', draf.subtotal ?? true),
      opsi('rekap', 'Tabel rekap', draf.rekap ?? true),
      opsi('grand', 'Total keseluruhan', draf.grand ?? true),
      opsi('kebutuhan', 'Kolom kebutuhan RS', !!draf.kebutuhan)),
    el('datalist', { id: 'se-ruang' }, ...[...new Set([...saranJudul, ...RUANG])].map((v) => el('option', { value: v }))),
    isi,
    el('div', { className: 'gs-kaki' },
      el('button', { type: 'button', className: 'gs-btn', textContent: 'Tambah kelompok', onclick: () => { bekukan(); draf.kelompok.push({ id: `k${Date.now()}`, judul: '' }); kotor = true; render(); isi.scrollTop = isi.scrollHeight; } }),
      el('button', { type: 'button', className: 'gs-btn se-kiri', textContent: 'Kembalikan semua ke awal', onclick: () => { draf = { aktif: true, baris: {}, kebutuhan: draf.kebutuhan }; kotor = true; dlg.querySelectorAll('.se-opsi input').forEach((c, n) => { c.checked = n < 4 || !!draf.kebutuhan; }); render(); } }),
      el('button', { type: 'button', className: 'gs-btn', textContent: 'Batal', onclick: () => dlg.close() }),
      el('button', { type: 'button', className: 'gs-btn gs-utama', textContent: 'Simpan summary', onclick: () => {
        if (document.activeElement?.blur) document.activeElement.blur();
        dlg.close(); onSimpan(draf);
      } })));
  dlg.addEventListener('cancel', (e) => { if (kotor) { e.preventDefault(); toast('Tekan Batal untuk membuang perubahan', 'warning'); } });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  render();
  dlg.showModal();
}

