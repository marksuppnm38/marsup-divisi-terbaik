// Pintu masuk "Gabung sesi" dari daftar Konversi Berjalan & Riwayat. Hanya memilih sesi; penggabungannya
// tetap lewat gabung-sesi.js (tersimpan di sesi utama, diatur lagi di tab Buat SPH).
const normRs = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export const rsBeda = (daftar) => new Set(daftar.map((s) => normRs(s.rs)).filter(Boolean)).size > 1;
// Usulan sesi utama: yang produknya paling banyak (seri: yang dipilih duluan).
export const usulUtama = (daftar) => daftar.reduce((a, b) => (b.jumlah > a.jumlah ? b : a), daftar[0]);

export function installGabungPilih(S) {
  const pilihan = new Map(); // id -> { id, rs, nama, jumlah }
  const el = (tag, props = {}, ...anak) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...anak);
    return n;
  };

  const tandai = (btn) => {
    const on = pilihan.has(btn.dataset.id);
    btn.classList.toggle('on', on);
    if (btn.type === 'checkbox') { btn.checked = on; return; }
    btn.setAttribute('aria-pressed', String(on));
    btn.querySelector('span').textContent = on ? 'Dipilih' : 'Pilih untuk gabung';
  };

  // Dipanggil renderer kartu.
  S.tombolGabung = (s, jumlah, nama) => {
    if (!jumlah) return '';
    const e = S.escapeHtmlAttr;
    const on = pilihan.has(String(s.id));
    return `<button type="button" class="rc-act gabung-pilih-btn${on ? ' on' : ''}" aria-pressed="${on}" data-id="${e(s.id)}" data-rs="${e(s.nama_rs || '')}" data-nama="${e(nama)}" data-n="${jumlah}"><i class="ti ti-git-merge"></i><span>${on ? 'Dipilih' : 'Pilih untuk gabung'}</span></button>`;
  };

  // Versi checkbox untuk baris daftar Riwayat: pilihan dan bar yang sama.
  S.centangGabung = (s, jumlah, nama) => {
    if (!jumlah) return '';
    const e = S.escapeHtmlAttr;
    return `<input type="checkbox" class="gabung-pilih-btn gabung-cek"${pilihan.has(String(s.id)) ? ' checked' : ''} aria-label="Pilih ${e(nama)} untuk gabung" title="Pilih untuk gabung" data-id="${e(s.id)}" data-rs="${e(s.nama_rs || '')}" data-nama="${e(nama)}" data-n="${jumlah}">`;
  };

  const bars = [...document.querySelectorAll('.gp-bar')];
  function renderBar() {
    const n = pilihan.size;
    bars.forEach((bar) => {
      bar.hidden = !n;
      if (!n) return bar.replaceChildren();
      bar.replaceChildren(
        el('span', { textContent: n < 2 ? '1 sesi dipilih, pilih minimal 1 lagi' : `${n} sesi dipilih` }),
        el('button', { type: 'button', className: 'gs-btn', textContent: 'Batal', onclick: batal }),
        el('button', { type: 'button', className: 'gs-btn gs-utama', textContent: 'Gabung jadi 1 SPH', disabled: n < 2, onclick: konfirmasi }));
    });
  }
  function batal() {
    pilihan.clear();
    document.querySelectorAll('.gabung-pilih-btn').forEach(tandai);
    renderBar();
  }

  // Capture: jalan sebelum listener kartu, supaya klik ini tidak ikut membuka sesi.
  [S.sesiList, S.riwayatList].forEach((list) => list.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.gabung-pilih-btn');
    if (!btn) return;
    ev.stopPropagation();
    const { id, rs, nama, n } = btn.dataset;
    if (pilihan.has(id)) pilihan.delete(id);
    else pilihan.set(id, { id, rs, nama, jumlah: Number(n) });
    tandai(btn);
    renderBar();
  }, true));

  function konfirmasi() {
    const daftar = [...pilihan.values()];
    const awal = usulUtama(daftar);
    const radio = daftar.map((s) => el('label', { className: 'gs-opsi' },
      el('input', { type: 'radio', name: 'gp-utama', value: s.id, checked: s === awal }),
      el('span', {}, el('strong', { textContent: s.nama }), el('small', { textContent: `${s.jumlah} produk` }))));
    const dlg = el('dialog', { className: 'gs-dialog gp-dialog' },
      el('h3', { textContent: 'SPH disimpan di sesi mana?' }),
      el('p', { textContent: 'Nama RS dan sales di SPH ikut sesi ini. Produk di sesi lain tidak diubah.' }),
      ...radio,
      ...(rsBeda(daftar) ? [el('p', { className: 'gs-warn', textContent: 'Nama RS di sesi yang dipilih tidak sama. Pastikan memang untuk satu penawaran.' })] : []),
      el('div', { className: 'gs-kaki' },
        el('button', { type: 'button', className: 'gs-btn', textContent: 'Batal', onclick: () => dlg.close() }),
        el('button', { type: 'button', className: 'gs-btn gs-utama', textContent: 'Lanjut ke SPH', onclick: () => {
          const utama = dlg.querySelector('input[name="gp-utama"]:checked').value;
          dlg.close();
          lanjut(utama, daftar.map((s) => s.id).filter((id) => id !== utama));
        } })));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  async function lanjut(utama, sumber) {
    try {
      await S.openSesi(utama);
      if (String(S.currentSesiId) !== utama) return; // openSesi sudah menampilkan error-nya
      await S.gabung.tambahSumber(sumber); // selesai disimpan dulu, baru tab SPH memuat ulang
      batal();
      S.switchClipTab('sph');
    } catch (_) {
      S.showToast('Gagal menggabungkan sesi, pilihan masih tersimpan. Coba lagi.', 'error');
    }
  }
}
