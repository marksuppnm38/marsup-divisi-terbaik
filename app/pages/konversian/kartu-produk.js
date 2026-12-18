// Kartu produk: SATU sumber untuk Cari Produk (Konversian) dan tab Family (Product Manager).
import { kunciBrand, brandChipHtml } from '../../../shared/brand-identitas.js';
import { grubSetChipHtml, punyaGrubSet } from './grub-set.js';
import { totalQty } from './cari-diset.js';

function rupiahRingkas(n) {
  n = Math.abs(Math.round(n));
  const f = (v, suf) => 'Rp ' + (Math.round(v * 10) / 10).toLocaleString('id-ID') + ' ' + suf;
  if (n >= 1e9) return f(n / 1e9, 'M');
  if (n >= 1e6) return f(n / 1e6, 'jt');
  if (n >= 1e3) return f(n / 1e3, 'rb');
  return 'Rp ' + n.toLocaleString('id-ID');
}
export function lampiranCardLabel(n) { return n != null ? String(n) : ''; }

// Badge status e-Katalog per kartu hasil. Hijau "Ada di e-Katalog v6" HANYA
// buat link bersih (URL doang). Link yang ada catatan tambahan (mis. "UPDATE
// HARGA TAPI MASIH NYANTOL ORDERAN") sengaja TIDAK dianggap ada di e-Katalog —
// harganya belum tentu valid — jadi dikasih badge kuning + isi catatannya.
function katalogBadgeHtml(S, r) {
  const L = S.parseLinkV6(r.link_v6);
  const verified = S.isVerified(r);
  const vIcon = verified ? ' <i class="ti ti-rosette-discount-check-filled" style="font-size:13px;color:#1d9bf0" title="Verified Product — tayang di INAPROC"></i>' : '';
  if (L.state === 'bersih') {
    return `<a href="${S.escapeHtmlAttr(L.url)}" target="_blank" rel="noopener" class="badge-katalog-yes" data-role="link-katalog" title="Ada di e-Katalog v6 — klik untuk membuka"><i class="ti ti-circle-check" style="font-size:12px"></i> e-Kat v6${vIcon}</a>`;
  }
  if (verified && L.state !== 'catatan') {
    // tayang & verified di INAPROC, tapi Link V6 belum diisi di database kita
    return `<span class="badge-katalog-yes" data-role="verified-tanpa-link" title="Sudah Verified di INAPROC, Link V6 belum diisi di CRUD Produk"><i class="ti ti-rosette-discount-check-filled" style="font-size:13px;color:#1d9bf0"></i> Verified INAPROC · Link V6 belum diisi</span>`;
  }
  if (L.state === 'catatan') {
    const ringkas = L.catatan.length > 48 ? L.catatan.slice(0, 48) + '…' : L.catatan;
    const tip = 'Link V6 belum bersih — ada catatan: ' + L.catatan;
    return `<span class="badge-katalog-no" data-role="link-katalog-catatan" title="${S.escapeHtmlAttr(tip)}" style="color:var(--amber-text,#8a5314);border-color:var(--amber,#c97c2a);background:var(--amber-bg,#fbf0de)"><i class="ti ti-alert-circle" style="font-size:12px"></i> Link V6 ada catatan${ringkas ? ': ' + S.escapeHtmlAttr(ringkas) : ''}</span>`;
  }
  if (r.status_inaproc === 'Disetujui') {
    return `<span class="badge-katalog-no" title="Disetujui INAPROC — siap dibuatkan Link V6" style="color:var(--rust-text,#8F3620);border-color:var(--rust,#B8492F);background:var(--rust-bg,#FBE8E2)"><i class="ti ti-alert-triangle" style="font-size:12px"></i> Disetujui INAPROC — siap dibuatkan Link V6!</span>`;
  }
  return `<span class="badge-katalog-no" title="Belum ada di e-Katalog"><i class="ti ti-circle-x" style="font-size:12px"></i> Belum di e-Kat</span>`;
}

export function kartuProdukHtml(S, r, { tipeCampur = false, ctaHtml = '', inClip = false, lampiran = true } = {}) {
    const tahunIni = new Date().getFullYear();
    const isSet = r.tipe && r.tipe.toUpperCase() === 'SET';
    const hargaTampil = S.modeSwasta ? r.harga_swasta : r.harga_ekat;
    const tahunTampil = S.modeSwasta ? r.tahun_harga_swasta : r.tahun_harga;
    const stokBadge = S.stokBadgeHtml(r, isSet);
    // SECURITY FIX 2026-08-14 (+ diperluas hari ini): konsisten dengan
    // renderClipItemHtml — escape SEMUA field yang datang dari DB (bisa
    // diisi manual lewat CRUD Produk oleh staf manapun) sebelum masuk
    // innerHTML/atribut, bukan cuma nama_produk. kode_produk/kode_asli/
    // no_akd/tipe semuanya kolom teks bebas di database — kalau
    // salah satunya kebetulan diisi karakter HTML (sengaja atau gak),
    // tanpa escape ini bakal jadi stored XSS yang nyerang SEMUA user lain
    // yang buka hasil pencarian yang sama, bukan cuma yang ngisi datanya.
    const kode = S.escapeHtmlAttr(r.kode_produk||'');
    const kodeAsli = S.escapeHtmlAttr(r.kode_asli||'');
    const namaEsc = S.escapeHtmlAttr(r.nama_produk||'');
    const noAkdEsc = S.escapeHtmlAttr(r.no_akd||'');
    // Kode asli (kode vendor) menggantikan KFA di baris meta. Disembunyikan kalau kosong atau sama dengan kode produk
    // (tidak ada gunanya menampilkan nilai yang sama dua kali).
    const adaKodeAsli = !!(r.kode_asli && String(r.kode_asli).trim() && String(r.kode_asli).trim().toLowerCase() !== String(r.kode_produk || '').trim().toLowerCase());
    const tipeEsc = S.escapeHtmlAttr(r.tipe||'');
    const tahunEsc = S.escapeHtmlAttr(String(tahunTampil || ''));

    // HARGA + baris kecil di bawahnya. Ada pagu -> selisih terhadap pagu; tanpa pagu -> tahun harga
    // (kuning kalau bukan tahun ini, supaya harga basi kelihatan tanpa perlu dibaca).
    const hargaNum = hargaTampil ? Number(hargaTampil) : null;
    const adaPagu = S.pagu != null && hargaNum != null && Number.isFinite(hargaNum);
    const selisih = adaPagu ? hargaNum - S.pagu : 0;
    const lebihPagu = adaPagu && selisih > 0;
    const priceHtml = hargaNum
      ? `<span class="rcard-price${lebihPagu ? ' is-over' : ''}" data-copy="${S.escapeHtmlAttr(S.rupiah(hargaNum))}" data-copy-label="Harga" title="${S.modeSwasta ? 'Harga swasta' : 'Harga e-Katalog'}${tahunEsc ? ' ' + tahunEsc : ''} — klik untuk salin">${S.rupiah(hargaNum)}</span>`
      : `<span class="rcard-price is-empty">${S.modeSwasta ? 'Harga swasta belum ada' : 'Harga belum ada'}</span>`;
    let subHtml = '';
    if (adaPagu) {
      subHtml = selisih === 0
        ? `<span class="rcard-sub is-ok" title="Pagu ${S.escapeHtmlAttr(S.rupiah(S.pagu))}">pas pagu</span>`
        : `<span class="rcard-sub ${lebihPagu ? 'is-over' : 'is-ok'}" title="Pagu ${S.escapeHtmlAttr(S.rupiah(S.pagu))}">${lebihPagu ? 'lebih ' : 'sisa '}${rupiahRingkas(selisih)}</span>`;
    } else if (hargaNum && tahunEsc) {
      const basi = Number(tahunTampil) < tahunIni;
      subHtml = `<span class="rcard-sub${basi ? ' is-stale' : ''}" title="${basi ? 'Harga tahun ' + tahunEsc + ' — bukan tahun ini' : 'Tahun harga'}">Harga ${tahunEsc}</span>`;
    }

    // Penanda di samping nama: hanya yang memang membedakan produk ini dari yang lain.
    // Jenis (Set/Unit/Instrumen) cuma ditampilkan kalau hasilnya CAMPUR jenis — kalau semuanya sama (mis. semua Set), label itu cuma bising.
    const tipeUp = (r.tipe || '').toUpperCase();
    const tipeLabel = tipeUp === 'SET' ? 'Set' : tipeUp === 'UNIT' ? 'Unit' : tipeUp === 'INSTRUMENT' ? 'Instrumen' : tipeEsc;
    const flags = [
      (r.tipe && tipeCampur) ? `<span class="rcard-flag" title="Jenis produk">${tipeLabel}</span>` : '',
      punyaGrubSet(r.tipe) ? grubSetChipHtml(r.grub_set, S.escapeHtmlAttr) : '', // REG/PRO/MIK/... untuk SET & UNIT; kosong (set ADLER / lama) = tanpa chip
      (!S.modeSwasta && !S.isProdukFirm(r)) ? `<span class="rcard-flag is-warn" title="Link V6 masih ada catatan — tidak dipakai buat konversi">Belum firm</span>` : '',
      (r._diset && r._diset.length) ? `<span class="rcard-flag" title="${S.escapeHtmlAttr(r._diset.map(x => x.itemKode.join(', ') + ' ×' + x.qty).join(' · '))}">Memuat ×${totalQty(r)}</span>` : '',
      r.dict_istilah ? `<span class="rcard-flag is-dict" title="Cocok dengan istilah di Dictionary: ${S.escapeHtmlAttr(r.dict_istilah)}"><i class="ti ti-book-2"></i>Dictionary</span>` : ''
    ].join('');

    const kunciTema = kunciBrand(r.brand); // '' = tanpa tema → tanpa garis aksen; nilai hanya dari tabel konstanta
    // Susunan: judul | status (stok, e-Kat) | harga | aksi — kolom tetap supaya stok & harga bisa dipindai lurus ke bawah.
    // Kode / AKD / kode asli hanya bahan lookup: kecil, redup, bisa diblok dobel-klik.
    return `<div class="rcard rc3${inClip?' selected':''}"${kunciTema ? ` data-brand="${kunciTema}"` : ''} data-kode="${kode}">
      <div class="rcard-title">
        <span class="rcard-name"${namaEsc ? ` data-copy="${namaEsc}" data-copy-label="Nama produk"` : ''} title="${namaEsc}${namaEsc ? ' — klik untuk salin' : ''}">${namaEsc||'—'}</span>${flags}
      </div>
      <div class="rcard-status">
        <div class="rcard-stok">${stokBadge}</div>
        <div class="rcard-kat">${S.modeSwasta ? '' : katalogBadgeHtml(S, r)}</div>
      </div>
      <div class="rcard-harga">${priceHtml}</div>
      <div class="rcard-cta">${ctaHtml}</div>
      <div class="rcard-meta">
        <span class="brand-slot">${brandChipHtml(r.brand, S.escapeHtmlAttr)}</span>
        <span class="mi mi-kode"${kode ? ` data-copy="${kode}" data-copy-label="Kode"` : ''} title="Kode produk — klik untuk salin"><span>${kode||'—'}</span></span>
        ${r.no_akd?`<span class="mi mi-akd" data-copy="${noAkdEsc}" data-copy-label="No. AKD" title="No. AKD — klik untuk salin"><b class="mi-lab">AKD</b><span>${noAkdEsc}</span></span>`:''}
        ${adaKodeAsli?`<span class="mi mi-asli" data-copy="${kodeAsli}" data-copy-label="Kode asli" title="Kode asli — klik untuk salin"><b class="mi-lab">ASLI</b><span>${kodeAsli}</span></span>`:''}
      </div>
      <div class="rcard-sub-wrap">${subHtml}</div>
      <div class="rcard-tools">
        <button type="button" class="rc-tool btn-banding${S.cmpPin === kode ? ' is-pin' : ' rc-tool-aux'}" data-kode="${kode}" aria-pressed="${S.cmpPin === kode}" title="${S.cmpPin === kode ? 'Batal pilih A' : S.cmpPin ? 'Jadikan B' : 'Bandingkan'}" aria-label="${S.cmpPin === kode ? 'Batal pilih A' : S.cmpPin ? 'Jadikan B untuk dibandingkan' : 'Bandingkan produk'}">${S.cmpPin === kode ? '<b class="cmp-a">A</b>' : ''}<i class="ti ti-columns-2"></i></button>
        <button type="button" class="rc-tool rc-tool-aux btn-lihat-gambar" data-kode="${kode}" data-kode-asli="${kodeAsli}" data-nama="${namaEsc}" title="Lihat gambar" aria-label="Lihat gambar"><i class="ti ti-eye"></i></button>
        <button type="button" class="rc-tool rc-tool-aux btn-copy-produk" data-kode="${kode}" title="Copy info produk" aria-label="Copy info produk"><i class="ti ti-copy"></i></button>
        <button type="button" class="rc-tool rc-tool-aux btn-edit-produk" data-kode="${kode}" title="Edit produk ini" aria-label="Edit produk ini"><i class="ti ti-settings"></i></button>
        ${lampiran ? `<button type="button" class="rc-tool rc-tool-text btn-lampiran" data-kode="${kode}" data-is-set="${isSet}" title="Lihat lampiran${isSet ? ' (isi set)' : ''}" aria-label="Lihat lampiran"><i class="ti ti-file-text"></i>${isSet ? `<span data-lampiran-label="${kode}">${lampiranCardLabel(S.cachedSetItemCount(r))}</span>` : ''}</button>` : ''}
      </div>
    </div>`;
}

export function stokBadgeHtml(S, r, isSet, qty) {
  // Hasil search sudah tampil, status stok masih di-fetch di belakang (lihat runSearch).
  if (r.stok_pending) return `<span class="mi stok-unknown"><i class="ti ti-loader-2"></i><span>Cek stok…</span></span>`;
  const need = S.qtyButuh(qty);
  const status = S.stokStatusUntukQty(r, need);
  const hasStok = r.stok_qty != null && r.stok_qty !== '';
  const detail = hasStok ? (isSet ? `bisa rakit ${r.stok_qty} set` : `${r.stok_qty} pcs`) : '';
  const butuhTxt = need > 1 ? `butuh ${need}` : '';
  const title = hasStok ? S.escapeHtmlAttr(`${detail}, qty diminta ${need}`) : '';
  const join = (...parts) => parts.filter(Boolean).join(' · ');
  if (status === 'READY') {
    return `<span class="mi stok-ready" title="${title}"><i class="ti ti-circle-check"></i><span>${S.escapeHtmlAttr(join('Ready', detail, butuhTxt))}</span></span>`;
  }
  if (status === 'INDENT') {
    // Stok 0 tanpa qty diminta > 1 cukup "Indent" (sama seperti sebelumnya); kalau ada qty diminta,
    // angka stok tetap ditampilkan walau 0 supaya terbaca "stok 0, butuh 10".
    const showDetail = hasStok && (Number(r.stok_qty) > 0 || need > 1);
    return `<span class="mi stok-indent" title="${title}"><i class="ti ti-clock"></i><span>${S.escapeHtmlAttr(join('Indent', showDetail ? detail : '', butuhTxt))}</span></span>`;
  }
  if (isSet) {
    // data-set-kode memicu popover rincian komponen yang kurang; popover itu butuh jumlah komponen
    // (cuma ada di hasil search), jadi di item Clipboard (tanpa angka itu) dipasang teks biasa saja.
    const popAttrs = r.stok_komponen_total
      ? ` data-set-kode="${S.escapeHtmlAttr(r.kode_produk || '')}" data-terdata="${r.stok_komponen_terdata||0}" data-total="${r.stok_komponen_total}" style="cursor:help"`
      : '';
    return `<span class="mi stok-warn"${popAttrs}><i class="ti ti-alert-triangle"></i><span>${r.stok_komponen_total ? 'Stok ' + (r.stok_komponen_terdata||0) + '/' + r.stok_komponen_total : 'Stok blm lengkap'}</span></span>`;
  }
  return `<span class="mi stok-unknown"><i class="ti ti-help"></i><span>Stok: -</span></span>`;
}
export function parseLinkV6(raw) {
  const t = String(raw == null ? '' : raw).replace(/[\u00a0\u200b-\u200d\ufeff]/g, ' ').trim();
  if (!t) return { state: 'kosong', url: null, catatan: '' };
  if (/^https?:\/\/\S+$/i.test(t)) return { state: 'bersih', url: t, catatan: '' };
  const m = t.match(/https?:\/\/\S+/i);
  if (!m) return { state: 'invalid', url: null, catatan: t };
  const catatan = t.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
  return { state: 'catatan', url: m[0], catatan };
}

// CSS kartu & modal Bandingkan ada di style.css/mobile.css Konversian. Dipakai halaman lain (tab Family),
// jadi pemuatnya di sini: build hanya menulis ulang `new URL('./x.css', import.meta.url)` yang sefolder.
function pasangCss(id, href) {
  if (document.getElementById(id)) return Promise.resolve();
  return new Promise((ok) => {
    const l = Object.assign(document.createElement('link'), { id, rel: 'stylesheet', href });
    l.onload = l.onerror = ok;
    document.head.appendChild(l);
  });
}
export async function muatCssKartu() {
  await pasangCss('page-konversian-style', new URL('./style.css', import.meta.url).href);
  await pasangCss('page-konversian-mobile', new URL('./mobile.css', import.meta.url).href); // wajib setelah style.css
}
