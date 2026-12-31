// Finish state footer panel konversi: tampil saat sesi 'closed' DAN punya Record.
// Kalau isi Clipboard beda dari Record terakhir, footer balik ke mode kerja ("Record revisi").
// Harga yang DIKIRIM ke Record. Dipakai submit Record (index.js) dan pembanding di bawah, supaya tidak bisa beda.
import { pesanError } from '../../../shared/pesan-error.js';
export const hargaRecord = (i, swasta) => Number(swasta ? (i.harga_swasta || 0) : (i.harga_ekat || 0));

export function installFinishState(S) {
  const $ = (id) => document.getElementById(id);
  const box = $('clip-done'), footer = box && box.closest('.clip-footer');
  if (!footer) return;
  let rec = null, items = '', totalRec = 0, kirim = false, kerja = false, seq = 0;
  // Sama dengan pembanding RPC record_konversi: kode, qty, harga. Beda di salah satunya = REV baru.
  const sidik = (rows) => rows.map(r => `${r.kode_produk}:${r.qty || 1}:${Number(r.harga || 0)}`).sort().join('|');
  const barisLayar = () => S.clipboard.map(i => ({ kode_produk: i.kode_produk, qty: i.qty || 1, harga: hargaRecord(i, S.modeSwastaOutput) }));
  const info = document.createElement('div');
  info.className = 'clip-diff';
  info.setAttribute('role', 'status');
  footer.querySelector('.clip-foot-actions').before(info);

  function render() {
    const closed = S.sesi.isClosed;
    const layar = barisLayar();
    const sama = !!rec && sidik(layar) === items;
    const done = closed && sama && !kerja;
    $('clip-selesai-chip').hidden = !closed;
    box.hidden = !done;
    footer.toggleAttribute('data-selesai', done);
    const label = closed && rec && !sama ? 'Record revisi' : 'Record Konversi';
    const btn = S.btnRecord;
    if (btn.dataset.label !== label) {
      btn.dataset.label = label;
      btn.innerHTML = `<i class="ti ti-clipboard-check"></i> ${label}`;
    }
    let beda = '';
    if (closed && rec && !sama) {
      const total = layar.reduce((t, r) => t + r.harga * r.qty, 0);
      beda = total === totalRec ? 'Isi Clipboard beda dari Record terakhir.'
        : `Beda dari Record: ${S.rupiah(totalRec)} → ${S.rupiah(total)}`;
    }
    if (info.textContent !== beda) info.textContent = beda;
    if (!done) return;
    const ok = !!rec.synced_to_sheet;
    box.dataset.state = kirim ? 'kirim' : ok ? 'ok' : 'gagal';
    $('clip-done-title').textContent = kirim ? 'Mengirim ke Sheet…' : ok ? 'Konversi selesai' : 'Belum masuk Sheet';
    $('clip-done-sub').textContent = kirim || ok
      ? `Tercatat${ok ? ', masuk Sheet' : ''}${rec.link ? ', link Drive tersimpan' : ''}. Sesi sudah ditutup.`
      : 'Record sudah aman di sistem. Sesi sudah ditutup.';
    const main = $('clip-done-main');
    main.textContent = ok || kirim ? 'Mulai sesi baru' : 'Kirim ulang ke Sheet';
    main.disabled = kirim;
    $('clip-done-alt').textContent = ok || kirim ? 'Lihat di Riwayat' : 'Mulai sesi baru';
    $('clip-done-link').hidden = !rec.link;
  }

  async function muat() {
    const n = ++seq, id = S.currentSesiId;
    if (!S.sesi.isClosed || !id) { rec = null; render(); return; }
    try {
      const get = async (path) => {
        const res = await S.sesiFetch(path);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      };
      const [r] = await get(`konversi_record?sesi_id=eq.${encodeURIComponent(id)}&select=id,link,synced_to_sheet,grand_total&order=revisi.desc,created_at.desc&limit=1`);
      const list = r ? await get(`konversi_item?konversi_record_id=eq.${r.id}&select=kode_produk,qty,harga&limit=2000`) : [];
      if (n !== seq) return;
      rec = r || null; items = sidik(list); totalRec = Number(r?.grand_total || 0);
    } catch { if (n !== seq) return; rec = null; } // gagal baca: tetap mode kerja, jangan klaim selesai
    render();
  }

  $('clip-done-main').addEventListener('click', async () => {
    if (!rec || rec.synced_to_sheet) { $('btn-sesi-baru').click(); return; }
    kirim = true; render();
    try { await S.sendRecordToSheetById(rec.id); }
    catch (err) { S.showToast('Gagal kirim ke Sheet', 'error', { detail: pesanError(err) }); }
    kirim = false; muat();
  });
  $('clip-done-alt').addEventListener('click', () => {
    if (rec && !rec.synced_to_sheet) $('btn-sesi-baru').click();
    else S.subtabRiwayat.click();
  });
  $('clip-done-link').addEventListener('click', () => {
    navigator.clipboard.writeText(rec.link)
      .then(() => S.showToast('Link Drive disalin'))
      .catch(() => S.showToast('Gagal menyalin link', 'error'));
  });
  $('clip-done-work').addEventListener('click', () => { kerja = true; render(); });

  const mo = new MutationObserver(render);
  mo.observe($('clip-list'), { childList: true, subtree: true });
  mo.observe($('clip-total-harga'), { childList: true, characterData: true, subtree: true });
  mo.observe($('com-swasta'), { attributes: true, attributeFilter: ['class'] });
  S.sesi.on(() => { rec = null; kerja = false; muat(); });
  // Dipanggil alur Record: true = lagi kirim, false = sudah kelar (baca ulang dari server).
  S.finishState = (sedang) => { kirim = sedang; if (sedang) { kerja = false; render(); } else setTimeout(muat, 600); };
  muat();
}
