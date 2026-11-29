// "Cuma permintaan terbaru yang hidup" untuk pencarian: tiap pencarian baru MEMBATALKAN request jaringan pencarian
// sebelumnya (AbortController), bukan sekadar mengabaikan hasilnya. Mengetik cepat tidak lagi menumpuk RPC berat
// (mis. operator diset:) di database. Murni (tanpa DOM) supaya bisa dites node --test.
//
// Pembatalan = fetch melempar AbortError. Pemanggil WAJIB menelannya lewat isAbort(): itu bukan kegagalan, cuma
// tanda pencarian ini sudah digantikan (hasil basi memang sudah dibuang oleh penjaga searchSeq di runSearch).

export function createTerbaruSaja() {
  let ctrl = null;
  return {
    /** Batalkan yang sebelumnya (kalau masih jalan), mulai yang baru. Balikkan AbortSignal untuk yang baru. */
    mulai() {
      if (ctrl) ctrl.abort();
      ctrl = new AbortController();
      return ctrl.signal;
    },
    /** Batalkan yang sedang jalan tanpa mulai yang baru (mis. kotak cari dikosongkan). */
    batalkan() {
      if (ctrl) { ctrl.abort(); ctrl = null; }
    },
  };
}

/** Error ini akibat dibatalkan (fetch: AbortError / DOMException ABORT_ERR = 20), bukan kegagalan sungguhan? */
export function isAbort(err) {
  return !!err && typeof err === 'object' && (err.name === 'AbortError' || err.code === 20);
}
