// Static markup for the konversian page, extracted from konversian.html.
// Kept as a plain template string (zero-build: no bundler to import .html as text).
// The 3 inline <script> blocks that used to sit between these markup chunks
// (theme-init, conv-flow-ux overlay, theme-toggle bind) are NOT here — they run
// from index.js's mount() instead, in the same relative order as the original page.
export const KONVERSIAN_MARKUP = `

<!-- AUTH: this module used to have its own login gate here (#auth-gate/
     #gate-email/#gate-password/#gate-login-btn/#gate-status). It's consolidated
     into shared/auth-gate.js now: router.js never mount()s this module until
     the ONE shared gate confirms a session that is both authenticated AND
     allowed_users-whitelisted -- so by the time this markup is ever inserted
     into the DOM, login is already done. See index.js's mount() for what
     replaced the old initAuth()/checkWhitelist()/showGate() trio. #app-root
     therefore no longer needs to start hidden. -->
<div id="app-root" class="door-cari" style="display:flex;flex-direction:column;height:100vh;overflow:hidden">
<!-- SPA integration fix: this used to be a hand-styled <header> that only
     LOOKED similar to the shared topbar after enough CSS tweaks -- it was
     never actually the same component, which is exactly why it still read
     as "a second app" next to the sidebar even once colors/height/borders
     were made to match. This is now the literal .pw-topbar/.pw-topbar-crumb/
     .pw-topbar-actions markup every other module (dashboard/stok/
     crud-produk/export-gambar/kompres-pdf) uses -- same class, same
     component, not a lookalike. Everything this module actually needs
     beyond a breadcrumb (the Cari Cepat/Konversi tabs, session status,
     presence, clipboard count, "Catat Permintaan RS") moved into its own
     .konv-toolbar row directly underneath -- a second, module-scoped row
     is a normal pattern (Vercel/Linear both do a thin identity bar + a
     tab/status row below it for a specific view), not a compromise. -->
<div class="pw-topbar">
  <!-- Two-level breadcrumb: "Conversion Workspace" (static module name,
     matches the sidebar's own section header for this module -- see
     MODULES in app/pages/home/markup.js) followed by whichever sub-page
     is actually active (switchSubTab() in index.js keeps
     #pw-topbar-crumb-text in sync -- "Cari Produk" on load, "Konversi
     Berjalan" once you're looking at a session, etc.). A prior pass
     dropped the static module name entirely to avoid duplicating the
     sidebar, but across the app this reads as "which module am I in"
     info that the dynamic tab name alone doesn't give you -- so it's
     back, now as the first breadcrumb segment rather than the whole
     string, same pattern CRUD Produk's crumb uses. -->
  <div class="pw-topbar-crumb">Konversi <span class="pw-topbar-crumb-sep">/</span> <strong id="pw-topbar-crumb-text" role="heading" aria-level="1">Cari Produk</strong></div>
  <div class="pw-topbar-actions">
    <button class="session-indicator empty" id="session-indicator" type="button" title="Mulai sesi konversi baru">
      <span class="session-indicator-dot" id="session-indicator-dot"></span>
      <i class="ti ti-plus"></i>
      <span id="session-indicator-text">Mulai sesi baru</span>
    </button>
    <!-- Gabungan status koneksi + siapa aja yang online, satu badge aja (dulu 2
         terpisah, kerasa penuh) — dot warna = status koneksi, avatar = presence.
         Detail (nama, status online/away, teks koneksi) muncul di tooltip. -->
    <div class="rt-live" id="rt-live" style="display:none" title="">
      <span class="rt-status-dot" id="rt-status-dot"></span>
      <div class="rt-avatar-cluster" id="rt-avatar-cluster"></div>
    </div>
    <div class="header-right">
      <span class="clip-count" id="hdr-clip-count-wrap" role="button" tabindex="0" title="Tutup clipboard" aria-label="Buka/tutup clipboard"><span class="hdr-clip-label">Clipboard: <span id="hdr-count">0</span> item</span><i class="ti ti-layout-sidebar-right-collapse" id="hdr-clip-toggle-ic"></i></span>
      <button class="toggle-btn" id="btn-permintaan" type="button" title="Catat Permintaan RS untuk sesi ini"><i class="ti ti-clipboard-text"></i> <span class="toggle-btn-label">Permintaan RS</span><span class="toggle-btn-count" id="btn-permintaan-count" hidden></span></button>
    </div>
    <button class="panel-collapse-btn" id="panel-search-collapse-btn" type="button" title="Ciutkan panel pencarian"><i class="ti ti-chevron-left"></i></button>
    <button class="toggle-btn" id="settings-toggle" title="Preferensi" aria-label="Preferensi"><i class="ti ti-settings"></i></button>
  </div>
</div>
<!-- The Cari Cepat / Konversi door-switch pills that used to live here are
     gone -- see index.js's switchDoor()/session-indicator click handler.
     They were a real, separate mechanism (door-cari mode hides the
     subtab-row + clipboard panel for a stripped-down search-only view;
     door-konversi shows everything), NOT the same thing as the subtab
     row -- but as a pair of manually-clicked topbar buttons, sitting
     right next to a status pill that ALREADY jumps straight into the
     full "Konversi Berjalan" view, they were a second way to do the same
     navigation, in a filled-blue pill style that didn't match anything
     else in the app besides itself. The underlying door mechanism is
     untouched and still auto-escalates from minimal to full exactly like
     before (opening a session, adding a first item to the clipboard,
     clicking the status pill below) -- only the redundant manual toggle
     UI is gone. 
<!-- Beranda/Stok links from the old header are gone for real (not just
     hidden) -- both were plain <a> tags with zero JS binding anywhere in
     this file, 100% redundant with the sidebar's own Dashboard/Stok
     entries, so there was nothing to preserve by keeping them.
     #theme-toggle and #btn-logout are NOT the same situation -- they stay,
     unrendered, for a real functional reason: index.js's settings-modal
     theme switch calls \`document.getElementById('theme-toggle').click()\`
     to reuse the one real toggle implementation (see renderSettingsList()),
     and #btn-logout's listener is this page's actual call to
     PNMAuth.logout(). Removing these nodes -- not just hiding them --
     would need refactoring that logic to not depend on the DOM element,
     which is out of scope for a visual-integration pass on this file's
     ~2400 lines. display:none is enough to make them invisible while
     keeping both working exactly as before. -->
<div class="konv-legacy-controls">
  <button id="theme-toggle" aria-label="Ganti tema"><i class="ti ti-moon" id="theme-icon"></i></button>
  <button id="btn-logout" aria-label="Keluar"><i class="ti ti-logout"></i> <span class="toggle-btn-label">Keluar</span></button>
</div>


<div id="offline-banner"><i class="ti ti-wifi-off"></i><span>Koneksi internet terputus — perubahan mungkin belum tersimpan.</span></div>

<div class="workspace" id="workspace">
  <!-- PANEL KIRI: SEARCH -->
  <div class="panel-search" id="panel-search">
    <div class="panel-search-rail" id="panel-search-rail" title="Buka panel pencarian" role="button" tabindex="0">
      <i class="ti ti-search"></i>
      <i class="ti ti-chevron-right"></i>
    </div>
    <div class="panel-header">
      <div class="subtab-row">
        <button class="subtab-btn active" id="subtab-cari" type="button"><i class="ti ti-search"></i> Cari Produk</button>
        <button class="subtab-btn" id="subtab-sesi" type="button"><i class="ti ti-list-details"></i> Konversi Berjalan <span class="subtab-badge" id="sesi-badge" style="display:none">0</span><span class="subtab-badge todo" id="todo-badge" style="display:none" title="Perlu tindakan">0</span></button>
        <button class="subtab-btn" id="subtab-riwayat" type="button"><i class="ti ti-history"></i> Riwayat</button>
        <button class="subtab-btn" id="subtab-project" type="button"><i class="ti ti-folders"></i> Project</button>
        <button class="subtab-btn" id="subtab-converter" type="button"><i class="ti ti-clipboard-copy"></i> Converter</button>
        <button class="subtab-btn" id="subtab-setcari" type="button"><i class="ti ti-box-multiple"></i> Cari SET <span class="subtab-badge" id="setcari-badge" style="display:none">0</span></button>
        <button class="subtab-btn" id="subtab-dictionary" type="button"><i class="ti ti-book-2"></i> Dictionary</button>
      </div>
      <div id="cari-controls">
        <div class="search-wrap">
          <i class="ti ti-search"></i>
          <input id="search-input" type="text" placeholder="Nama produk, kode, AKD, KFA…" autocomplete="off"/>
          <button class="clear-btn" id="clear-btn" title="Bersihkan pencarian" aria-label="Bersihkan pencarian"><i class="ti ti-x"></i></button>
          <div id="autocomplete"></div>
        </div>
        <div class="filters">
          <div class="seg" role="group" aria-label="Jenis produk">
            <button class="toggle-btn tipe-btn" id="ti-instrument" data-tipe="INSTRUMENT">Instrumen</button>
            <button class="toggle-btn tipe-btn" id="ti-set" data-tipe="SET">Set</button>
            <button class="toggle-btn tipe-btn" id="ti-unit" data-tipe="UNIT">Unit</button>
          </div>
          <span class="f-sep" aria-hidden="true"></span>
          <button class="toggle-btn" id="tready" type="button" aria-pressed="false" title="Hanya produk dengan stok Ready (SET yang data komponennya belum lengkap tidak dihitung)">Ready</button>
          <button class="toggle-btn" id="tverif" title="Hanya produk Verified (centang biru INAPROC)"><i class="ti ti-rosette-discount-check-filled" style="color:#1d9bf0"></i> Verified</button>
          <button class="toggle-btn" id="tlink" type="button" aria-pressed="false" title="Hanya produk yang sudah punya link e-Katalog v6 (link bersih, tanpa catatan)"><i class="ti ti-link"></i> Ada link</button>
          <button class="toggle-btn" id="takd">AKD</button>
          <button class="toggle-btn" id="tswasta">Harga Swasta</button>
          <button class="toggle-btn" id="tmore" type="button" aria-expanded="false" title="Tampilkan filter lain: Ada link, AKD"><i class="ti ti-adjustments-horizontal"></i> Filter</button>
          <label class="pagu-field" id="pagu-box" title="Pagu dari RS (opsional) — setiap harga diberi selisih terhadap pagu. Bisa diketik 150jt atau 150.000.000">
            <span class="pagu-lab">Pagu</span>
            <input id="pagu-input" type="text" inputmode="decimal" placeholder="Rp" autocomplete="off" spellcheck="false" aria-label="Pagu dalam Rupiah"/>
            <button type="button" id="pagu-clear" hidden aria-label="Hapus pagu"><i class="ti ti-x"></i></button>
          </label>
          <span id="brand-pills" class="brand-pills" role="group" aria-label="Filter brand"></span>
          <span id="grub-pills" class="brand-pills" role="group" aria-label="Filter grub set"></span>
        </div>
      </div>
    </div>
    <div class="panel-body" id="panel-body-cari">
      <div class="pane-scroll">
      <div id="err"></div>
      <div class="meta-row">
        <div id="meta"></div>
        <span class="kbd-hint" tabindex="0" role="note" aria-label="Pintasan keyboard" title="↑↓ pilih produk · ⇧↑↓ pilih beberapa · Ctrl+C salin info · Enter tambah ke Konversi"><i class="ti ti-keyboard"></i></span>
        <select class="filter-select" id="sort-select" style="display:none">
          <option value="relevance">Paling relevan</option>
          <option value="harga_desc">Harga: Tertinggi</option>
          <option value="harga_asc">Harga: Terendah</option>
          <option value="stok_ready_dulu">Stok: Ready dulu</option>
          <option value="stok_indent_dulu">Stok: Indent dulu</option>
        </select>
      </div>
      <div id="hint"><i class="ti ti-search"></i><p>Ketik untuk mulai mencari produk.<br>Klik "Copy" buat nyalin info produknya, atau "Tambahkan ke Konversi" kalau mau dijadiin bagian kerjaan.</p></div>
      <div id="loading"></div>
      <div id="empty"><i class="ti ti-search-off"></i><p>Produk tidak ditemukan.<br>Coba kata kunci lain.</p></div>
      <div id="results"></div>
      </div>
      <div id="pagination"></div>
    </div>
    <div class="panel-body" id="panel-body-sesi" style="display:none">
      <div class="pane-top">
      <div class="sesi-toolbar">
        <button class="sesi-new-pill" id="btn-sesi-baru" type="button" title="Mulai Sesi Baru (Alt+Shift+M)" aria-keyshortcuts="Alt+Shift+M"><i class="ti ti-plus"></i> Sesi baru</button>
        <button class="sesi-refresh-btn" id="btn-sesi-refresh" type="button" title="Muat ulang" aria-label="Muat ulang"><i class="ti ti-refresh"></i></button>
      </div>
      </div>
      <div class="pane-scroll">
      <div id="sesi-list-loading" style="display:none;text-align:center;padding:24px;color:var(--text-muted)"><i class="ti ti-loader-2"></i> Memuat sesi…</div>
      <div id="sesi-list-error" style="display:none;color:var(--danger);font-size:12px;padding:8px 2px;line-height:1.5"></div>
      <div class="clip-empty" id="sesi-list-empty" style="display:none">
        <i class="ti ti-list-details"></i>
        <p>Belum ada konversi yang berjalan.<br><span class="teks-desktop">Klik “Sesi baru” di atas</span><span class="teks-hp">Ketuk tombol + lalu “Sesi baru”</span>, sesinya muncul di sini.</p>
      </div>
      <!-- Kotak "Perlu tindakan" (auto-record.js): sembunyi sendiri kalau gak ada yang perlu dikerjain. -->
      <div id="todo-inbox" style="display:none"></div>
      <div class="gp-bar" hidden></div>
      <div id="sesi-list"></div>
      </div>
    </div>
    <div class="panel-body" id="panel-body-riwayat" style="display:none">
      <!-- Compact single-purpose filter toolbar (search + 2 selects share one
           row, refresh sits at the end) -- previously a 3-row stack (a
           .sesi-toolbar label+refresh row, a full-width 36px search input in
           its own padded block, then a 2nd row for the selects) that read as
           an old full-page filter bar dropped into a narrow side panel. All
           three controls now use the shared global .search-wrap/.filter-select/
           .toggle-btn classes (same as everywhere else in the app) instead of
           one-off inline styles, so it also picks up whatever those look like
           app-wide instead of drifting from them. Same ids, same filter/summary
           behavior -- purely a markup/CSS restructure. -->
      <div class="pane-top">
      <div class="riwayat-toolbar">
        <div class="search-wrap riwayat-toolbar-search">
          <i class="ti ti-search"></i>
          <input id="riwayat-search-input" type="text" placeholder="Cari barang, RS, PIC, atau sales…" autocomplete="off"/>
          <button class="clear-btn" id="riwayat-clear-btn"><i class="ti ti-x"></i></button>
        </div>
        <select class="filter-select" id="riwayat-sales-filter">
          <option value="">Semua Sales</option>
        </select>
        <select class="filter-select" id="riwayat-period-filter">
          <option value="semua">Semua Waktu</option>
          <option value="7hari">7 Hari Terakhir</option>
          <option value="30hari">30 Hari Terakhir</option>
          <option value="90hari">90 Hari Terakhir</option>
          <option value="bulanini">Bulan Ini</option>
          <option value="bulanlalu">Bulan Lalu</option>
        </select>
      </div>
      <!-- Scope pencarian: "Barang" nyari ke isi konversi (kode/nama produk di
           konversi_item + sesi_konversi_item), "RS · PIC · Sales" nyari ke
           header sesinya aja (perilaku lama), "Semua" gabungan keduanya. -->
      <!-- Satu tempat untuk dua baris: tanpa kata pencarian = chip status (#riwayat-summary), saat mencari = "Cari di". -->
      <div class="riwayat-saring">
      <div class="riwayat-scope" id="riwayat-scope" role="group" aria-label="Cari berdasarkan">
        <span class="riwayat-scope-label">Cari di</span>
        <button type="button" class="riwayat-scope-btn active" data-scope="semua">Semua</button>
        <button type="button" class="riwayat-scope-btn" data-scope="barang">Barang</button>
        <button type="button" class="riwayat-scope-btn" data-scope="permintaan">Permintaan RS</button>
        <button type="button" class="riwayat-scope-btn" data-scope="transaksi">RS · PIC · Sales</button>
      </div>
      <div id="riwayat-summary" class="riwayat-summary" style="display:none"></div>
      </div>
      </div>
      <div class="pane-scroll">
      <div id="riwayat-list-loading" style="display:none;text-align:center;padding:24px;color:var(--text-muted)"><i class="ti ti-loader-2"></i> Memuat riwayat…</div>
      <div id="riwayat-list-error" style="display:none;color:var(--danger);font-size:12px;padding:8px 2px;line-height:1.5"></div>
      <div class="clip-empty" id="riwayat-list-empty" style="display:none">
        <i class="ti ti-history"></i>
        <p>Belum ada sesi yang selesai.<br>Sesi yang di-Record atau di-Selesaikan bakal muncul di sini.</p>
      </div>
      <div class="gp-bar" hidden></div>
      <div id="riwayat-list"></div>
      </div>
    </div>
    <!-- ===== PROJECT (2026-10-12): kelompok beberapa konversi satu instansi + klik e-Kat di level project.
         Isi dirender penuh oleh project.js ke #prj-root. ===== -->
    <div class="panel-body" id="panel-body-project" style="display:none">
      <div id="prj-root"></div>
    </div>
    <div class="panel-body" id="panel-body-converter" style="display:none">
      <div class="conv-scroll">
      <div class="conv-input-wrap">
        <p class="conv-hint" id="conv-hint">Tempel kode produk atau kode asli, satu baris per produk. Nama dari customer boleh ditambahkan setelah kode, dipisah tab atau spasi. Kode dicocokkan persis ke katalog.</p>
        <textarea id="conv-input" class="conv-input" aria-describedby="conv-hint" spellcheck="false" placeholder="RB999-KE921-B99-U238&#9;WSD S.
RB999-KE921-B99-U109&#9;THT COMPLETE S. 2"></textarea>
        <div class="conv-run-row">
          <select id="conv-kunci" class="conv-select" data-ui-icon="ti-barcode" aria-label="Jenis kode yang ditempel" title="Jenis kode yang ditempel. Otomatis mencoba kode produk dulu, lalu kode asli.">
            <option value="auto">Otomatis (kode produk atau kode asli)</option>
            <option value="kode_produk">Kode produk</option>
            <option value="kode_asli">Kode asli</option>
          </select>
          <button class="pr-add-clip-btn" id="btn-conv-proses" type="button"><i class="ti ti-list-search"></i> Cocokkan ke katalog</button>
          <button class="toggle-btn" id="btn-conv-retry-err" type="button" style="display:none"><i class="ti ti-refresh"></i> Ulangi yang error</button>
          <button class="toggle-btn" id="btn-conv-clear" type="button"><i class="ti ti-eraser"></i> Kosongkan</button>
        </div>
      </div>
      <div id="conv-status" class="conv-status" role="status" aria-live="polite"></div>
      <div id="conv-results" class="conv-results"></div>
      </div>
      <div id="conv-actions" class="conv-actions" style="display:none">
        <!-- Footer ini menempel di dasar panel (bukan sticky di dalam area scroll).
             Tombol kiri menulis ke sesi konversi di server. Grup kanan murni baca: hasil
             Converter disalin ke Excel atau Sheet tanpa lewat Clipboard, jadi tidak membuat
             sesi. Copy Tabel (converter-bulk.js) menjaga urutan dan jumlah baris sama dengan
             input, baris yang tidak ketemu tetap ada dan ditandai. -->
        <button class="pr-add-clip-btn" id="btn-conv-add-all" type="button"><i class="ti ti-clipboard-plus"></i> Tambah yang dicentang ke Clipboard</button>
        <div class="conv-actions-copy" role="group" aria-label="Salin hasil tanpa membuat sesi">
          <select id="conv-preset" class="conv-select" data-ui-icon="ti-columns" aria-label="Kolom yang disalin" title="Kolom yang disalin">
            <option value="kdhl">Kode, deskripsi, harga, link</option>
            <option value="peta">Peta kode input ke kode produk dan kode asli</option>
            <option value="lengkap">Lengkap, dengan AKD, stok, dan catatan</option>
          </select>
          <button class="toggle-btn" id="btn-conv-copy-tabel" type="button" title="Salin semua baris sebagai tabel (bukan cuma yang dicentang), siap ditempel ke Excel atau Sheet"><i class="ti ti-table-export"></i> Copy Tabel</button>
          <button class="toggle-btn" id="btn-conv-copy-gambar" type="button" title="Salin baris yang dicentang sebagai tabel berisi kode, deskripsi, qty, dan gambar. Di Google Sheets, tempel dengan Ctrl+Shift+V."><i class="ti ti-photo"></i> Copy + Gambar</button>
        </div>
        <span class="conv-actions-note">Menyalin tidak membuat sesi konversi.</span>
      </div>
    </div>

    <!-- ===== CARI SET MENDEKATI: dulu tool HTML terpisah (tempel kode_produk
         manual ke textarea). Sekarang jadi subtab di sini, otomatis pakai
         kode_produk dari item yang ada di Clipboard sesi ini — gak perlu
         copy-paste kode lagi. Berdiri sendiri kayak Converter/Dictionary,
         gak nyentuh logic tab lain.

         2026-08-22: ditambah 2 pintu sumber kode (Clipboard / Paste-an) —
         sering kali user punya daftar kode produk siap pakai (dari sistem
         lain / RS) yang mau langsung dicocokkan ke SET terdekat TANPA
         nambahin ke Clipboard dulu. ===== -->
    <div class="panel-body" id="panel-body-setcari" style="display:none">
      <div class="setcari-top">
      <div class="setcari-bar">
        <div class="setcari-seg" role="group" aria-label="Sumber kode produk">
          <button class="toggle-btn on" id="setcari-src-clip" type="button" aria-pressed="true"><i class="ti ti-clipboard-list"></i> <span class="toggle-btn-label">Dari Clipboard</span></button>
          <button class="toggle-btn" id="setcari-src-paste" type="button" aria-pressed="false"><i class="ti ti-clipboard-text"></i> <span class="toggle-btn-label">Tempel dari sheet</span></button>
        </div>
        <button class="pr-add-clip-btn" id="setcari-search-btn" type="button" disabled><i class="ti ti-search"></i> Cari SET Mendekati</button>
      </div>
      <label class="setcari-sub-toggle" title="Item SET yang sekeluarga dengan produk input tapi beda ukuran (dalam toleransi) ikut dihitung sebagai substitusi. Persen persis tetap ditampilkan terpisah.">
        <input type="checkbox" id="setcari-sub-chk" checked> Termasuk substitusi ukuran
      </label>
      <div class="setcari-sub-opts" id="setcari-sub-opts">
        <label>Toleransi ukuran
          <select id="setcari-tol" class="conv-select" data-ui-icon="ti-ruler-2" aria-label="Toleransi ukuran substitusi">
            <option value="5.01">± 0,5 cm</option>
            <option value="10.01">± 1 cm</option>
            <option value="20.01">± 2 cm</option>
          </select>
        </label>
        <label title="Biasanya TC (tungsten carbide) dan non-TC tidak boleh saling menggantikan. Nyalakan hanya bila memang diizinkan."><input type="checkbox" id="setcari-tc-chk"> Izinkan TC ↔ non-TC</label>
      </div>
      <p class="setcari-source-label" id="setcari-source-label"><b>0</b> produk di Clipboard dibandingkan dengan isi tiap SET</p>
      <div id="setcari-paste-wrap" class="setcari-paste-wrap" style="display:none">
        <textarea id="setcari-paste-input" class="setcari-paste-input" aria-label="Daftar item permintaan, satu baris satu item" spellcheck="false" placeholder="Tempel daftar item dari sheet, satu baris satu item (qty boleh ikut)&#10;Gunting perban 14 cm 2 pcs&#10;Metzenbaum TC 18 cm&#10;Kode produk juga boleh, mis. RB999-KE921-B99-U238"></textarea>
      </div>
      <div class="setcari-status" id="setcari-status" role="status" aria-live="polite"></div>
      </div>
      <div class="setcari-scroll">
      <!-- Empty state = penjelasan fungsi (bukan cuma "kosong"). #setcari-intro tampil selama belum
           ada pencarian; #setcari-empty-msg dipakai buat pesan hasil nihil (lihat set-mendekati.js). -->
      <div class="clip-empty setcari-empty" id="setcari-empty">
        <div class="setcari-intro" id="setcari-intro">
          <i class="ti ti-box-multiple"></i>
          <h3 class="setcari-intro-title">Cari SET yang isinya paling mirip</h3>
          <p class="setcari-intro-desc">Punya daftar produk dan mau tahu SET mana di katalog yang paling cocok? Sistem membandingkan produkmu dengan isi tiap SET.</p>
          <ol class="setcari-steps">
            <li><span class="setcari-step-no">1</span><span><b>Tempel daftar item</b> dari sheet permintaan (nama biasa atau kode), atau pakai produk dari Clipboard.</span></li>
            <li><span class="setcari-step-no">2</span><span>Klik <b>Cari SET Mendekati</b>. Cek <b>pemetaan</b> tiap baris ke produk kita, ganti kalau keliru.</span></li>
            <li><span class="setcari-step-no">3</span><span>SET muncul <b>urut dari yang paling mirip</b>. Buka <b>Bandingkan</b>, lengkapi justifikasi, lalu <b>Salin tabel</b> ke Excel.</span></li>
          </ol>
          <div class="setcari-sample" aria-hidden="true">
            <div class="setcari-sample-tag">Contoh tampilan hasil</div>
            <div class="setcari-card">
              <div class="setcari-card-top">
                <div class="setcari-card-id">
                  <div class="setcari-kode">KODE-SET-CONTOH</div>
                  <div class="setcari-nama">Nama SET tampil di sini</div>
                  <div class="setcari-cocok">7 dari 9 item SET cocok</div>
                </div>
                <div class="setcari-score-wrap">
                  <div class="setcari-score high">78%</div>
                  <div class="setcari-bar-track"><div class="setcari-bar-fill" style="width:78%"></div></div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <p class="setcari-empty-msg" id="setcari-empty-msg" hidden></p>
      </div>
      <div class="setcari-map" id="setcari-map" hidden></div>
      <div class="setcari-list" id="setcari-list"></div>
      </div>
    </div>

    <!-- ===== DICTIONARY: histori istilah customer vs produk Robust yang dipilih.
         Murni baca data historis (bukan AI). Berdiri sendiri, tidak menyentuh
         logic Search / Konversi / Riwayat / Converter yang sudah ada. ===== -->
    <div class="panel-body" id="panel-body-dictionary" style="display:none">
      <div class="dict-scroll">
      <div class="dict-stats-row">
        <div class="dict-stat-card">
          <div class="dict-stat-value" id="dict-stat-istilah">—</div>
          <div class="dict-stat-label">Istilah customer unik</div>
        </div>
        <div class="dict-stat-card">
          <div class="dict-stat-value" id="dict-stat-produk">—</div>
          <div class="dict-stat-label">Produk pernah dipilih</div>
        </div>
        <div class="dict-stat-card">
          <div class="dict-stat-value" id="dict-stat-alias">—</div>
          <div class="dict-stat-label">Alias</div>
        </div>
      </div>

      <div class="dict-toolbar">
        <div class="search-wrap dict-search">
          <i class="ti ti-search"></i>
          <input id="dict-search-input" class="dict-search-input" type="text" placeholder="Cari istilah atau produk" aria-label="Cari di dictionary" autocomplete="off"/>
          <button class="clear-btn" id="dict-clear-btn" type="button" aria-label="Bersihkan pencarian"><i class="ti ti-x"></i></button>
        </div>
        <select class="filter-select" id="dict-filter-select" aria-label="Filter status">
          <option value="semua">Semua status</option>
          <option value="consistent">Consistent</option>
          <option value="multiple">Multiple</option>
        </select>
        <select class="filter-select" id="dict-sort-select" aria-label="Urutkan">
          <option value="frekuensi">Paling sering dipakai</option>
          <option value="alphabet">A sampai Z</option>
          <option value="terbaru">Terakhir dipakai</option>
        </select>
        <button class="toggle-btn" id="btn-dict-refresh" type="button" title="Muat ulang" aria-label="Muat ulang"><i class="ti ti-refresh"></i></button>
        <button class="toggle-btn" id="btn-prosedur-daftar" type="button" title="Review hasil urai prosedur di semua set"><i class="ti ti-category"></i> Prosedur</button>
        <button class="toggle-btn" id="btn-dict-tambah" type="button"><i class="ti ti-plus"></i> Tambah istilah</button>
      </div>

      <div id="dict-loading" class="dict-loading" style="display:none" role="status"><i class="ti ti-loader-2"></i> Memuat dictionary…</div>
      <div id="dict-error" class="dict-error" style="display:none"></div>
      <div class="clip-empty" id="dict-empty" style="display:none">
        <i class="ti ti-book-2"></i>
        <p>Dictionary masih kosong.<br>Isinya bertambah otomatis setiap item permintaan RS ditandai "TERPENUHI". Istilah juga bisa ditambahkan manual lewat "Tambah istilah".</p>
      </div>

      <div class="dict-table-wrap" id="dict-table-wrap" style="display:none">
        <table class="dict-table">
          <thead>
            <tr>
              <th scope="col">Istilah customer</th>
              <th scope="col" title="Consistent: satu istilah selalu dipenuhi satu produk. Multiple: lebih dari satu produk.">Status</th>
              <th scope="col" class="dict-col-freq">Frekuensi</th>
              <th scope="col">Terakhir dipakai</th>
            </tr>
          </thead>
          <tbody id="dict-table-body"></tbody>
        </table>
      </div>
      </div>
      <div id="dict-pagination" class="dict-pagination" style="display:none"></div>
    </div>
  </div>

  <!-- RESIZE HANDLE: seret buat atur lebar panel clipboard, dobel klik buat reset ke Normal -->
  <div class="clip-resize-handle" id="clip-resize-handle" title="Seret untuk mengubah lebar clipboard (dobel klik = reset)">
    <div class="clip-resize-grip"><i class="ti ti-grip-vertical"></i></div>
  </div>

  <!-- PANEL KANAN: CLIPBOARD -->
  <div class="panel-clip" id="panel-clip">
    <!-- Belum ada sesi DAN clipboard kosong: panel cukup satu pesan + satu tombol. Form RS/Sales/PIC, tab, dan
         footer tersembunyi (lewat [data-sesi-empty] di #app-root, lihat syncIdleState() di clipboard.js) dan
         muncul sendiri begitu sesi terbentuk, termasuk yang terbentuk otomatis saat produk ditambahkan. -->
    <div class="clip-idle" id="clip-idle">
      <i class="ti ti-clipboard-plus clip-idle-icon"></i>
      <div class="clip-idle-title">Belum ada sesi</div>
      <p class="clip-idle-text">Sesi terbuat otomatis saat kamu menambahkan produk dari hasil pencarian. Mulai sekarang kalau ingin mengisi data RS lebih dulu.</p>
      <button type="button" class="pr-add-clip-btn" id="btn-clip-idle-start" title="Mulai sesi baru (Alt+Shift+M)" aria-keyshortcuts="Alt+Shift+M"><i class="ti ti-plus"></i> Mulai sesi baru</button>
    </div>
    <!-- FIX: header+tabs+mode-toggle+summary dibungkus 1 wrapper sticky (lihat
         .clip-sticky-top di pnm-universal.css) supaya nempel jadi satu unit di
         atas panel-clip yang sekarang scrollable, bukan numpuk saling tindih
         kalau masing2 dikasih position:sticky sendiri-sendiri. -->
    <div class="clip-sticky-top" id="clip-sticky-top">
    <div class="clip-header" id="clip-header">
      <!-- ZONA A — INFO STRIP (1 baris). Identitas sesi (RS · Sales · PIC), status simpan,
           aktivitas realtime (lonceng), Minta Bantuan, Edit (pensil = buka/tutup form
           RS/Sales/PIC), Tutup. Semua ID sama persis dengan versi lama; yang berubah cuma
           posisi & tampilannya. #clip-header-compact SEKARANG SELALU TAMPIL (dulu cuma pas
           header collapsed). Form edit sekarang 1 baris inline, bukan 3 baris bertumpuk. -->
      <div class="clip-title-row">
        <div class="clip-title" title="Sesi Konversi"><i class="ti ti-building-hospital"></i></div>
        <div class="clip-id-line">
          <div class="clip-header-compact" id="clip-header-compact"></div>
        </div>
        <div class="clip-strip-actions">
          <span id="sesi-save-status" class="sesi-save-status"></span>
          <!-- Feed aktivitas realtime: sekarang ikon lonceng + popover (bukan baris yang numpang tinggi).
               Klik lonceng buat buka/tutup; toggle class rt-feed-collapsed tetap dari realtime.js. -->
          <div class="rt-feed-wrap rt-feed-collapsed" id="rt-feed-wrap" style="display:none">
            <button type="button" class="rt-feed-toggle" id="rt-feed-toggle" title="Aktivitas terbaru">
              <i class="ti ti-bell" id="rt-feed-toggle-icon"></i>
              <span id="rt-feed-toggle-label">Aktivitas terbaru</span>
            </button>
            <div class="rt-feed-collapsible">
              <div class="rt-feed-collapsible-inner">
                <div id="rt-activity-feed"></div>
              </div>
            </div>
          </div>
          <!-- Fase 4: Minta Bantuan & Ubah RS/Sales/PIC ada di menu ⋯ (ID & handler tetap, cuma dipindah DOM-nya).
               Keluar dari Sesi KEMBALI di samping Selesaikan Sesi: itu navigasi (tidak menulis apa pun), jadi harus selalu terjangkau. -->
          <div class="clip-sesi-exit" role="group" aria-label="Akhiri sesi">
            <button class="btn-leave-sesi clip-sesi-btn" id="btn-leave-sesi" type="button" disabled title="Keluar dari Sesi — tutup tampilan ini saja. Sesi tetap berjalan dan bisa dibuka lagi dari Konversi Berjalan.">
              <i class="ti ti-logout"></i><span class="clip-sesi-label">Keluar dari Sesi</span>
            </button>
          </div>
          <span class="clip-selesai-chip" id="clip-selesai-chip" hidden><i class="ti ti-check" aria-hidden="true"></i> Selesai</span>
          <div class="clip-more-wrap" id="clip-more-wrap">
            <button class="clip-header-icon-btn" id="clip-more-btn" type="button" title="Menu sesi" aria-label="Menu sesi" aria-haspopup="menu" aria-expanded="false" aria-controls="clip-more-menu">
              <i class="ti ti-dots"></i>
            </button>
            <div class="clip-more-menu" id="clip-more-menu" role="menu" aria-label="Menu sesi" hidden>
              <button class="clip-header-icon-btn clip-more-item" id="clip-header-toggle" type="button" role="menuitem" title="Ubah RS / Sales / PIC">
                <i class="ti ti-pencil" id="clip-header-toggle-icon"></i><span class="clip-more-lbl">Ubah RS / Sales / PIC</span>
              </button>
              <button class="clip-header-edit-btn clip-more-item" id="btn-butuh-bantuan" type="button" role="menuitem" title="Tandai sesi ini butuh bantuan tim"><i class="ti ti-lifebuoy"></i><span class="cheb-label">Minta Bantuan</span></button>
              <button class="btn-end-sesi clip-more-item" id="btn-end-sesi" type="button" role="menuitem" disabled title="Tutup sesi ini tanpa Record. Data tetap tersimpan, sesi keluar dari daftar Konversi Berjalan."><i class="ti ti-square-x" aria-hidden="true"></i><span>Tutup tanpa Record</span></button>
              <div class="clip-more-sep" role="separator"></div>
              <!-- Hapus semua dipindah dari footer (aksi destruktif, jarang): tetap lewat konfirmasi modal di handler clipboard.js -->
              <button class="btn-clear-all clip-more-item is-danger" id="btn-clear-all" type="button" role="menuitem"><i class="ti ti-trash" aria-hidden="true"></i><span>Hapus semua produk di Clipboard</span></button>
            </div>
          </div>
          <button class="clip-header-icon-btn" id="clip-close-btn" type="button" title="Tutup clipboard" aria-label="Tutup clipboard">
            <i class="ti ti-x"></i>
          </button>
        </div>
      </div>
      <div class="clip-header-form-collapsible" id="clip-header-form-collapsible">
        <div class="clip-header-form-inner">
          <div class="clip-header-form">
            <div class="form-group">
              <label>Nama RS / Instansi <span class="editing-badge" id="editing-badge-nama_rs"></span></label>
              <input id="inp-rs" type="text" placeholder="contoh: RSUD Dr. Soetomo"/>
            </div>
            <div class="form-group">
              <label>Keyword (masuk nama file konversian) <span class="editing-badge" id="editing-badge-label"></span></label>
              <input id="inp-label" type="text" maxlength="60" placeholder="contoh: ICU tambahan"/>
            </div>
            <div class="form-group">
              <label>Nama Sales <span class="editing-badge" id="editing-badge-nama_sales"></span></label>
              <input id="inp-sales" type="text" placeholder="Nama sales" list="sales-datalist" autocomplete="off"/>
            </div>
            <div class="form-group">
              <label>PIC Marsup (kamu) <span class="editing-badge" id="editing-badge-pic_marsup"></span></label>
              <input id="inp-marsup" type="text" placeholder="Nama kamu"/>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- TAB: Kebutuhan RS (pencocokan permintaan RS ↔ produk) vs Clipboard (hasil
         final yang mau di-export/record). Dulu dua-duanya ditumpuk vertikal dan
         rebutan tinggi di panel yang sempit — sekarang dipisah tab, jadi yang lagi
         dikerjakan dapat tinggi penuh, bukan diciutkan ke sebagian kecil layar. -->
    <div class="clip-tab-row" id="clip-tab-row">
      <button class="clip-tab-btn" id="clip-tab-btn-kb" type="button" data-tab="kb" title="Kebutuhan RS">
        <i class="ti ti-clipboard-text"></i> <span class="clip-tab-label">Kebutuhan<span class="clip-tab-extra"> RS</span></span> <span class="clip-tab-badge" id="clip-tab-badge-kb" style="display:none">0</span>
      </button>
      <button class="clip-tab-btn active" id="clip-tab-btn-list" type="button" data-tab="list" title="Clipboard">
        <i class="ti ti-clipboard"></i> <span class="clip-tab-label">Clipboard</span> <span class="clip-tab-badge" id="clip-tab-badge-list" style="display:none">0</span>
      </button>
      <button class="clip-tab-btn" id="clip-tab-btn-sph" type="button" data-tab="sph" title="Buat SPH">
        <i class="ti ti-file-text"></i> <span class="clip-tab-label"><span class="clip-tab-extra">Buat </span>SPH</span>
      </button>
    </div>
    <!-- Label tahap: satu baris kecil yang bilang "lagi di tahap apa" — diisi
         switchClipTab() (clipboard.js). -->
    <div class="clip-stage-label" id="clip-stage-label"></div>
    <div class="clip-summary-strip" id="clip-summary-strip" style="display:none"></div>
    </div><!-- /clip-sticky-top -->

    <div class="clip-tabs-wrap">
      <div class="clip-tab-panel" id="clip-tab-panel-kb" style="display:none">
        <div id="clip-kebutuhan-section" class="clip-kebutuhan-section">
          <div class="clip-empty" id="kb-empty-state">
            <i class="ti ti-clipboard-text"></i>
            <p>Belum ada Permintaan RS buat sesi ini.<br>Catat dulu — nama RS, sales, dan daftar item diisi sekaligus di satu form, lalu item otomatis dicocokkan ke produk.</p>
            <button type="button" class="pr-add-clip-btn" id="kb-empty-cta">
              <i class="ti ti-plus" aria-hidden="true"></i><span>Catat Permintaan RS</span>
            </button>
            <p class="kb-start-hint">Bisa tempel teks, upload Excel, atau screenshot.</p>
          </div>
          <div id="kb-real-content" style="display:none;flex:1;flex-direction:column;overflow:hidden;min-height:0">
            <!-- ZONA B (atas workbench): 1 baris tipis. Kiri = rollup harga/pagu/sisa (#kb-summary),
                 kanan = status "Diperbarui" + tombol muat ulang. Judul + hitungan lama disembunyiin
                 (hitungannya udah ada di chip filter), tapi elemennya TETAP ADA karena JS nulis ke situ. -->
            <div class="kb-head">
              <div class="kb-head-meta" style="display:none">
                <div class="kb-title" id="kb-title">Kebutuhan RS</div>
                <div class="kb-count" id="kb-count"></div>
              </div>
              <div class="kb-summary" id="kb-summary"></div>
              <div class="kb-head-btns">
                <button class="kb-add-section-btn" id="kb-add-section-btn" type="button" style="display:none" title="Kelompokkan item per sheet/ruangan (kayak tab sheet di Excel RS)"><i class="ti ti-plus"></i> Section</button>
                <span id="kb-refresh-status" class="kb-refresh-status"></span>
                <button class="kb-collapse-btn" id="kb-refresh-btn" title="Muat ulang (biar lihat update dari temen)"><i class="ti ti-refresh"></i></button>
                <button class="kb-collapse-btn" id="kb-collapse-btn" title="Ciutkan daftar" style="display:none"><i class="ti ti-chevron-up"></i></button>
              </div>
            </div>
            <!-- Tab section: 1 tab = 1 "sheet" (ruangan/kategori) di Excel RS,
                 persis kayak tab sheet Excel — klik ganti section aktif, +
                 nambah section baru, dobel-klik nama buat rename, drag buat
                 reorder. Diisi renderChecklist()/renderSectionTabs(), bukan
                 statis di markup ini. -->
            <div id="kb-section-tabs" class="kb-section-tabs" style="display:none"></div>
            <!-- Strip referensi screenshot yang sama kayak di modal intake — ditaruh di
                 luar kb-collapsible biar tetap keliatan walau daftar item lagi diciutkan. -->
            <div id="kb-ss-ref-strip" style="display:none"></div>
            <div class="kb-collapsible" id="kb-collapsible">
              <div class="kb-collapsible-inner">
                <div class="kb-collapsible-content">
                  <!-- Bar Auto-Match: ajakan / progres / filter hasil + "Pakai N yang cocok". Diisi renderAmBar() (permintaan-rs.js). -->
                  <div id="kb-am-bar" class="kb-am-bar" hidden></div>
                  <div id="kb-list" class="kb-list"></div>
                  <div class="kb-footer">
                    <div id="kb-record-status" class="kb-record-status"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="clip-tab-panel" id="clip-tab-panel-list">
        <div class="clip-body">
          <!-- Status brand PASIF (tanpa kontrol): campur Instrumen/Set kelihatan sebelum Export/Record/SPH, yang menanyakan sekali. -->
          <div id="brand-sesi-status" class="brand-sesi-status" role="status" aria-live="polite" hidden></div>
          <div class="clip-empty" id="clip-empty">
            <i class="ti ti-clipboard"></i>
            <p>Belum ada produk.<br>Klik hasil pencarian untuk menambahkan.</p>
          </div>
          <!-- Fase 4: satu chip ringkas menggantikan "Stok blm lengkap" yang berulang di tiap baris. Klik = saring ke yang bermasalah. -->
          <div class="clip-stok-bar" id="clip-stok-bar" hidden>
            <button type="button" class="clip-stok-chip" id="clip-stok-chip" aria-pressed="false"><i class="ti ti-alert-triangle" aria-hidden="true"></i><span id="clip-stok-chip-txt"></span></button>
          </div>
          <div id="clip-list"></div>
        </div>
      </div>

      <!-- BUAT SPH: generate Surat Penawaran Harga langsung dari item yang udah ada
           di Clipboard — gak perlu export Excel dulu terus upload lagi ke tool lain.
           Detail logic-nya ada di sph-module.js (dipisah biar konversian.js gak makin
           membengkak), tapi tetep satu halaman/satu app buat user. -->
      <div class="clip-tab-panel" id="clip-tab-panel-sph" style="display:none">
        <!-- Rangka dua kolom: kiri = isian surat (scroll sendiri, tombol Generate menempel di dasar
             kolom), kanan = kertas preview di atas "meja" + bar aksi (Download / Record) yang
             selalu kelihatan. Semua id dipertahankan; sph.js tidak perlu tahu soal rangka ini. -->
        <div class="sph-panel" id="sph-panel">
          <div class="sph-form" id="sph-form">
            <div class="sph-form-body">
              <section class="sph-group" aria-labelledby="sph-g-sumber">
                <h4 class="sph-group-title" id="sph-g-sumber">Produk</h4>
                <div id="sph-sumber" class="sph-span-2"></div>
              </section>

              <section class="sph-group" aria-labelledby="sph-g-surat">
                <h4 class="sph-group-title" id="sph-g-surat">Surat</h4>
                <div class="form-group sph-span-2">
                  <label for="sph-company">Perusahaan</label>
                  <select id="sph-company">
                    <option value="smy">PT Samaya Medika Indonesia (SMY)</option>
                    <option value="pnm">PT Pionir Nusantara Manufacturing (PNM)</option>
                    <option value="meto">PT Meto Cahaya Abadi (METO)</option>
                  </select>
                </div>
                <div class="form-group">
                  <label for="sph-prefix">Prefix nomor</label>
                  <input id="sph-prefix" type="text" placeholder="SPH-SMY"/>
                </div>
                <div class="form-group">
                  <label for="sph-nomor">Nomor urut</label>
                  <input id="sph-nomor" type="text" placeholder="cth: 001" inputmode="numeric"/>
                </div>
                <div class="form-group sph-span-2">
                  <label for="sph-tanggal">Tanggal surat</label>
                  <input id="sph-tanggal" type="date"/>
                </div>
              </section>

              <section class="sph-group" aria-labelledby="sph-g-tujuan">
                <h4 class="sph-group-title" id="sph-g-tujuan">Penerima</h4>
                <div class="form-group sph-span-2">
                  <label for="sph-rs">Nama RS / Instansi</label>
                  <input id="sph-rs" type="text" placeholder="Diisi otomatis dari form sesi"/>
                </div>
                <div class="form-group sph-span-2">
                  <label for="sph-sales">Nama sales</label>
                  <input id="sph-sales" type="text" placeholder="Diisi otomatis dari form sesi"/>
                </div>
              </section>

              <details class="sph-assets" id="sph-assets-details">
                <summary id="sph-assets-summary">Kop, footer, dan tanda tangan</summary>
                <div id="sph-asset-slots"></div>
              </details>

              <label class="sph-checkbox-row">
                <input type="checkbox" id="sph-include-lampiran" checked/>
                <span><b>Sertakan lampiran</b> rincian per-set, item satuan, dan brosur PDF, sama seperti Export ke Excel.</span>
              </label>
            </div>

            <div class="sph-actionbar">
              <div id="sph-validation" class="sph-validation" role="alert" style="display:none"></div>
              <div class="sph-ringkasan">
                <strong id="sph-total"></strong>
                <span class="sph-mode" role="group" aria-label="Mode harga">
                  <button type="button" id="sph-mode-ekat" class="active">e-Katalog</button>
                  <button type="button" id="sph-mode-swasta">Swasta</button>
                </span>
              </div>
              <button class="pr-add-clip-btn sph-btn-block sph-generate" id="sph-generate-btn" type="button">
                <i class="ti ti-file-text"></i> Generate SPH
              </button>
              <button class="pr-add-clip-btn sph-btn-block sph-doc-btn" id="sph-excel-btn" type="button" title="Sama persis dengan Export ke Excel di Konversian, termasuk semua sesi yang digabung.">
                <i class="ti ti-file-spreadsheet"></i> Export Excel konversian
              </button>
              <div id="sph-status" class="sph-status" role="status" aria-live="polite"></div>
            </div>
          </div>

          <div class="sph-preview-wrap" id="sph-preview-wrap">
            <div class="sph-doc-bar">
              <div class="sph-doc-title"><i class="ti ti-file-text"></i><span>Preview surat</span></div>
              <div class="sph-doc-actions">
                <a class="pr-add-clip-btn sph-doc-btn sph-doc-btn-primary" id="sph-download-link" style="display:none" download>
                  <i class="ti ti-download"></i> PDF
                </a>
                <a class="pr-add-clip-btn sph-doc-btn" id="sph-download-link-docx" style="display:none" download title="Versi Word yang bisa diedit, tampilan 1:1 dengan PDF (kop, tabel, TTD, footer, lampiran). Tabelnya tabel Word asli, copas ke Excel/Sheets selalu rapi.">
                  <i class="ti ti-file-type-docx"></i> DOCX
                </a>
                <button class="btn-record sph-doc-btn" id="sph-record-btn" type="button" style="display:none">
                  <i class="ti ti-clipboard-check"></i> Record SPH
                </button>
              </div>
            </div>
            <div class="sph-stage">
              <div class="clip-empty sph-empty" id="sph-preview-empty">
                <i class="ti ti-file-text"></i>
                <p>Preview muncul di sini setelah surat di-generate.<br>Isi surat: <span id="sph-item-count">0</span> produk <span id="sph-item-asal">dari sesi ini</span>.</p>
              </div>
              <iframe id="sph-preview-frame" title="Preview SPH" style="display:none"></iframe>
            </div>
          </div>
        </div>
      </div>

      <!-- Modul "Cari SET Mendekati" dipindah jadi subtab tersendiri (lihat
           panel-body-setcari di atas), sejajar Riwayat/Converter/Dictionary —
           bukan lagi nested di tab Clipboard. -->
    </div>

    <div class="clip-footer">
      <div class="clip-budget" id="clip-budget"></div>
      <!-- ZONA C — OUTPUT BAR. Total di baris sendiri, lalu Hitung nego + mode harga, lalu langkah kerja
           Export → Drive → Record (tombol solid mengikuti langkah, diatur CSS). ID tombol TETAP SAMA. -->
      <div class="clip-summary">
        <span><span id="clip-total">0</span> produk</span>
        <span id="clip-total-harga"></span>
      </div>
      <div class="clip-nego-row">
        <button type="button" class="clip-nego-btn" id="btn-hitung-nego" disabled title="Tambahkan produk ke Clipboard dulu"><i class="ti ti-percentage" aria-hidden="true"></i> Hitung nego</button>
        <button type="button" class="clip-nego-btn" id="btn-salin-wa" title="Tempel di Sheet jadi tabel, di WhatsApp jadi teks rapi. Harga sesuai mode Harga"><i class="ti ti-copy" aria-hidden="true"></i> Salin daftar</button>
        <div class="clip-output-mode-row" id="clip-output-mode-row" title="Nentuin harga & kolom link e-Katalog yang dipakai di Clipboard, Record, Export Excel, dan SPH">
          <span class="clip-output-mode-label">Harga</span>
          <div class="clip-output-mode-toggle">
            <span class="com-slider" aria-hidden="true"></span>
            <button type="button" class="com-btn active" id="com-ekat" data-mode="ekat">e-Katalog</button>
            <button type="button" class="com-btn" id="com-swasta" data-mode="swasta">Swasta</button>
          </div>
        </div>
      </div>

      <div class="clip-done" id="clip-done" hidden>
        <div role="status"><strong id="clip-done-title"></strong><span id="clip-done-sub"></span></div>
        <button type="button" class="clip-done-main" id="clip-done-main"></button>
        <div class="clip-done-row">
          <button type="button" id="clip-done-link">Salin link Drive</button>
          <button type="button" id="clip-done-alt"></button>
        </div>
        <button type="button" class="clip-done-more" id="clip-done-work">Export atau ubah lagi</button>
      </div>

      <div class="clip-foot-actions">
        <div class="conv-steps" id="conv-steps">
          <button class="btn-export conv-step" id="btn-export" data-step="export" disabled>
            <span class="conv-step-num">1</span>
            <span class="conv-step-check"><i class="ti ti-check"></i></span>
            <span class="conv-step-body">
              <span class="conv-step-label">Export ke Excel</span>
              <span class="conv-step-hint">Buat file rincian konversi</span>
            </span>
            <i class="ti ti-file-spreadsheet conv-step-icon"></i>
          </button>
          <div class="conv-step-connector"></div>
          <div class="conv-step-row" id="conv-step-drive-row">
            <button class="btn-export conv-step" id="btn-drive-upload" data-step="drive" disabled title="Aktif setelah Export ke Excel. Butuh sesi ini punya Permintaan RS (buat nentuin folder tahun).">
              <span class="conv-step-num">2</span>
              <span class="conv-step-check"><i class="ti ti-check"></i></span>
              <span class="conv-step-body">
                <span class="conv-step-label">Simpan ke Drive</span>
                <span class="conv-step-hint" id="conv-step-drive-hint">Aktif setelah Export selesai</span>
              </span>
              <i class="ti ti-cloud-upload conv-step-icon"></i>
            </button>
            <a class="conv-step-open" id="conv-step-drive-open" href="#" target="_blank" rel="noopener" title="Buka folder di Drive">
              <i class="ti ti-external-link"></i>
            </a>
          </div>
        </div>
        <button class="btn-record" id="btn-record" disabled>
          <i class="ti ti-clipboard-check"></i> Record Konversi
        </button>
      </div>
      <div class="clip-record-hint" id="clip-record-hint" aria-live="polite"></div>
    </div>
  </div>
</div>

<!-- MOBILE TABS -->
<div class="mobile-tabs">
  <button class="mobile-tab active" id="tab-search">
    <i class="ti ti-search"></i>
    <span>Cari Produk</span>
  </button>
  <button class="mobile-tab" id="tab-clip">
    <i class="ti ti-clipboard"></i>
    <span>Clipboard <span class="tab-badge" id="tab-badge" style="display:none">0</span></span>
  </button>
</div>

<!-- PROGRESS MODAL — sekarang punya 3 tampilan (loading/success/error) di satu
     overlay yang sama, dipilih oleh convFlow.js di bawah lewat MutationObserver
     yang mengamati #progress-label. Ini SENGAJA gak nyentuh cara konversian.js
     menjalankan/menutup modal ini — cuma "menumpangi" state yang sudah ada, jadi
     tetap jalan walau konversian.js belum diubah sama sekali. -->
<div class="modal-overlay" id="export-modal">
  <div class="modal-box conv-modal-box">
    <div id="export-modal-loading" class="conv-modal-state">
      <div class="conv-modal-icon-wrap loading"><i class="ti ti-loader-2"></i></div>
      <div class="modal-title" id="modal-title">Menyiapkan Export…</div>
      <div class="modal-sub" id="modal-sub">Mengambil data dan gambar produk</div>
      <div class="progress-track"><div class="progress-fill" id="progress-fill" style="width:0%"></div></div>
      <div class="progress-label" id="progress-label">0 / 0</div>
    </div>

    <div id="export-modal-success" class="conv-modal-state" style="display:none">
      <div class="conv-modal-icon-wrap success"><i class="ti ti-circle-check"></i></div>
      <div class="modal-title" id="conv-success-title">Export berhasil</div>
      <div class="modal-sub" id="conv-success-sub">File Excel sudah siap.</div>
      <div class="conv-success-file" id="conv-success-file" style="display:none">
        <i class="ti ti-file-spreadsheet"></i>
        <span id="conv-success-filename"></span>
      </div>

      <!-- LOKASI FILE — pengganti kalimat generik "sudah ada di folder Drive".
           Nunjukin breadcrumb folder tujuan + status link secara eksplisit:
             'checking' → masih nyari link (poll rec-link, lihat convFlow.js)
             'ready'    → link ketemu, tombol Buka/Salin aktif
             'unknown'  → link gak ketemu setelah ditunggu — jujur bilang gitu,
                          jangan pura-pura pasti tersimpan di lokasi tertentu -->
      <div class="conv-location" id="conv-location" style="display:none">
        <div class="conv-location-row">
          <i class="ti ti-folder conv-location-icon"></i>
          <span class="conv-location-path" id="conv-location-path">—</span>
        </div>
        <div class="conv-location-status" id="conv-location-status"></div>
        <div class="conv-location-actions" id="conv-location-actions" style="display:none">
          <a class="conv-loc-btn conv-loc-btn-primary" id="conv-location-open" href="#" target="_blank" rel="noopener">
            <i class="ti ti-external-link"></i> Buka di Drive
          </a>
          <button class="conv-loc-btn" id="conv-location-copy" type="button">
            <i class="ti ti-copy"></i> Salin link
          </button>
        </div>
      </div>

      <div class="conv-modal-actions">
        <button class="conv-btn-secondary" id="conv-success-close" type="button">Tutup</button>
        <button class="conv-btn-primary" id="conv-success-next" type="button" style="display:none">
          Lanjut <i class="ti ti-arrow-right"></i>
        </button>
      </div>
    </div>

    <div id="export-modal-error" class="conv-modal-state" style="display:none">
      <div class="conv-modal-icon-wrap error"><i class="ti ti-alert-circle"></i></div>
      <div class="modal-title">Gagal, coba lagi</div>
      <div class="modal-sub" id="conv-error-sub">Terjadi kendala saat memproses. Cek koneksi lalu ulangi.</div>
      <div class="conv-modal-actions">
        <button class="conv-btn-secondary" id="conv-error-close" type="button">Tutup</button>
      </div>
    </div>
  </div>
</div>


<!-- RECORD KONVERSI MODAL -->
<div class="modal-overlay" id="record-modal">
  <div class="record-modal-box">
    <div class="modal-title" style="margin-bottom:14px">Record ke Sheet Konversi</div>

    <div class="pr-nudge" id="pr-nudge">
      <i class="ti ti-alert-circle"></i>
      <div class="pr-nudge-text">
        <b>Belum ada Permintaan RS</b> yang dicatat buat sesi ini. Kalau ada, isi dulu biar ke-link ke record ini — kalau memang gak ada (mis. cek stok internal), lanjut aja gapapa.
        <div><button type="button" class="pr-nudge-btn" id="pr-nudge-btn">Isi Permintaan RS dulu</button></div>
      </div>
    </div>

    <div class="record-field">
      <label>Tanggal</label>
      <div class="ro" id="rec-tanggal">-</div>
    </div>
    <div class="record-field">
      <label>Rekanan / Customer / Distributor / Keyword</label>
      <div class="ro" id="rec-rs">-</div>
    </div>
    <div class="record-field">
      <label>PIC Sales</label>
      <div class="ro" id="rec-sales">-</div>
    </div>
    <div class="record-field">
      <label>Kategori</label>
      <div class="ro" id="rec-kategori">-</div>
    </div>
    <div class="record-field">
      <label>Value</label>
      <div class="ro" id="rec-value">-</div>
    </div>
    <div class="record-field">
      <label>Notes (opsional)</label>
      <textarea id="rec-notes" placeholder="Catatan tambahan…"></textarea>
    </div>
    <div class="record-field">
      <label>Link (opsional)</label>
      <input id="rec-link" type="text" placeholder="Link file/dokumen terkait (jika ada)"/>
    </div>

    <div id="record-status"></div>

    <div class="record-actions">
      <button id="record-cancel-btn">Batal</button>
      <button id="record-submit-btn">Record &amp; selesaikan sesi</button>
    </div>
  </div>
</div>

<!-- RECORD SPH MODAL — catatan terpisah dari "Record Konversi" di atas, khusus
     surat SPH yang di-generate lewat tab "Buat SPH" (lihat sph-module.js). -->
<div class="modal-overlay" id="record-sph-modal">
  <div class="record-modal-box">
    <div class="modal-title" style="margin-bottom:14px">Record ke Sheet Record SPH</div>

    <div class="record-field">
      <label>No. SPH</label>
      <div class="ro" id="rsph-nomor">-</div>
    </div>
    <div class="record-field">
      <label>Distributor</label>
      <div class="ro" id="rsph-distributor">-</div>
    </div>
    <div class="record-field">
      <label>Tanggal Surat</label>
      <div class="ro" id="rsph-tanggal">-</div>
    </div>
    <div class="record-field">
      <label>Customer</label>
      <div class="ro" id="rsph-customer">-</div>
    </div>
    <div class="record-field">
      <label>PIC Sales</label>
      <div class="ro" id="rsph-sales">-</div>
    </div>
    <div class="record-field">
      <label>Detail Penawaran</label>
      <div class="ro" id="rsph-detail">-</div>
    </div>
    <div class="record-field">
      <label>Total Value</label>
      <div class="ro" id="rsph-value">-</div>
    </div>
    <div class="record-field">
      <label>Nama File</label>
      <div class="ro" id="rsph-namafile">-</div>
    </div>
    <div class="record-field">
      <label>PIC (Owner)</label>
      <div class="ro" id="rsph-owner">-</div>
      <div class="helper-text">Diambil dari "PIC Marsup" di panel Clipboard — isi dulu di sana kalau masih kosong.</div>
    </div>
    <div class="record-field">
      <label>Link File (opsional)</label>
      <input id="rsph-link" type="text" placeholder="Link file PDF (Drive, dsb) — isi kalau sudah diupload"/>
    </div>

    <div id="record-sph-status"></div>

    <div class="record-actions">
      <button id="record-sph-cancel-btn">Batal</button>
      <button id="record-sph-submit-btn">Kirim ke Sheet</button>
    </div>
  </div>
</div>

<!-- STOK MODAL -->
<!-- Modal Stok dipindah ke stok.html (modul mandiri di index) -->

<!-- PERMINTAAN RS MODAL -->
<div class="modal-overlay" id="pr-modal">

  <div class="pr-modal-box" role="dialog" aria-modal="true" aria-labelledby="pr-modal-title">
    <div class="pr-head">
      <div class="pr-head-text">
        <h3 id="pr-modal-title">Catat Permintaan RS</h3>
        <div class="pr-sub" id="pr-modal-sub">Simpan daftar permintaan RS (paste teks atau upload Excel), otomatis dicocokkan ke katalog produk. Ini murni buat data insight — bukan proses konversi otomatis.</div>
      </div>
      <button type="button" class="pr-close" id="pr-close-x" aria-label="Tutup"><i class="ti ti-x"></i></button>
    </div>

    <div class="pr-scroll">
    <!-- Pesan status/galat: menempel di atas area scroll supaya selalu kelihatan, bukan jatuh
         di bawah tombol aksi yang menempel di dasar. Warna diset JS lewat style.color. -->
    <div id="pr-status-msg" role="status" aria-live="polite"></div>

    <!-- STATE AKTIF: sesi ini sudah punya Permintaan RS. Modal TIDAK langsung
         nampilin form kosong (itu yang bikin kesan "ketimpa") — tapi nunjukin
         isi permintaan yang tersimpan + dua aksi eksplisit: Tambah / Edit.
         Diisi renderPrActiveView() di permintaan-rs.js. -->
    <div id="pr-active-wrap" style="display:none">
      <div class="pr-active-meta" id="pr-active-meta"></div>
      <div class="pr-active-list" id="pr-active-list"></div>
      <div class="pr-active-note">Satu sesi = satu Permintaan RS. <b>Tambah item</b> menambahkan ke daftar ini tanpa mengubah yang lama. <b>Edit item</b> mengoreksi nama, qty, dan pagu yang sudah ada. Ikon tempat sampah di ujung baris menghapus satu item.</div>
      <div class="pr-actions">
        <button class="pr-cancel" id="pr-active-close-btn" type="button">Tutup</button>
        <button class="pr-cancel" id="pr-active-edit-btn" type="button"><i class="ti ti-pencil"></i> Edit item</button>
        <button class="pr-primary" id="pr-active-add-btn" type="button"><i class="ti ti-plus"></i> Tambah item</button>
      </div>
    </div>

    <!-- MODE EDIT: koreksi nama/qty item yang sudah tersimpan. Cuma baris yang
         berubah yang ditulis ke server. -->
    <div id="pr-edit-wrap" style="display:none">
      <div class="pr-edit-pagu">
        <div class="pr-field">
          <label for="pr-ed-pagu-total">Pagu total (Rp)</label>
          <input type="text" inputmode="numeric" id="pr-ed-pagu-total" placeholder="belum diisi"/>
        </div>
        <!-- Cuma muncul kalau Permintaan RS ini sudah dipecah jadi section: 1 input per section -->
        <div id="pr-ed-pagu-sections"></div>
      </div>
      <div class="pr-review-box">
        <div class="pr-review-info">Koreksi nama, qty, pagu satuan, atau jenis (SET / INSTRUMENT / UNIT). Hanya yang kamu ubah yang disimpan; status pencocokan item tidak berubah.</div>
        <div class="pr-edit-head"><span>Item diminta</span><span>Qty</span><span>Pagu satuan</span><span>Jenis</span></div>
        <div class="pr-edit-list" id="pr-edit-rows"></div>
      </div>
      <div class="pr-actions">
        <button class="pr-cancel" id="pr-edit-back-btn" type="button">Kembali</button>
        <button class="pr-primary" id="pr-edit-save-btn" type="button">Simpan perubahan</button>
      </div>
    </div>

    <!-- Strip referensi screenshot (kalau ada) — muncul begitu OCR selesai baca gambar,
         biar user bisa cek balik ke sumber pas ngedit hasil parse. RAM-only, gak
         diupload; lihat ssReferences di konversian.js. -->
    <div id="pr-ss-ref-strip" style="display:none"></div>

    <!-- Login sudah ditangani di gerbang awal (satu login buat seluruh app) -->
    <div id="pr-form-wrap">
      <div id="pr-header-fields">
        <div class="pr-row2">
          <div class="pr-field">
            <label for="pr-nama-rs">Nama RS / Instansi</label>
            <input type="text" id="pr-nama-rs" placeholder="RS ABC"/>
          </div>
          <div class="pr-field">
            <label for="pr-tanggal">Tanggal</label>
            <input type="date" id="pr-tanggal"/>
          </div>
          <div class="pr-field">
            <label for="pr-pic-sales">PIC sales</label>
            <input type="text" id="pr-pic-sales" placeholder="Nama sales" list="sales-datalist" autocomplete="off"/>
          </div>
          <!-- Satu datalist dipakai bareng oleh #inp-sales dan #pr-pic-sales, diisi dari
               tabel \`sales\` (master, sudah dinormalisasi) lewat loadSalesOptions(). -->
          <datalist id="sales-datalist"></datalist>
          <div class="pr-field">
            <label for="pr-pagu">Pagu (Rp) <span class="pr-opt">opsional</span></label>
            <input type="text" inputmode="numeric" id="pr-pagu" placeholder="cth: 150.000.000"/>
          </div>
          <div class="pr-field" style="grid-column:1/-1">
            <label for="pr-keyword">Keyword <span class="pr-opt">opsional, masuk nama file konversian</span></label>
            <input type="text" id="pr-keyword" maxlength="60" placeholder="cth: SET MINOR, POLI BEDAH MULUT"/>
          </div>
        </div>
      </div><!-- /pr-header-fields -->

      <div class="pr-tabs" role="tablist" aria-label="Sumber daftar permintaan">
        <button class="pr-tab active" id="pr-tab-teks" type="button"><i class="ti ti-clipboard-text"></i> Paste teks</button>
        <button class="pr-tab" id="pr-tab-excel" type="button"><i class="ti ti-file-spreadsheet"></i> Upload Excel</button>
        <button class="pr-tab" id="pr-tab-ss" type="button"><i class="ti ti-photo-scan"></i> Screenshot (OCR)</button>
      </div>

      <div id="pr-teks-wrap">
        <div class="pr-field">
          <label for="pr-teks">Daftar permintaan <span class="pr-opt">1 baris = 1 barang, qty boleh di depan atau belakang. Paste dari Excel (permintaan, qty, pagu satuan) juga bisa</span></label>
          <textarea id="pr-teks" placeholder="10 Trocar 5mm&#10;Laparoscopy set 2&#10;5 Infusion Pump"></textarea>
        </div>
      </div>
      <div id="pr-excel-wrap" style="display:none;">
        <div class="pr-field">
          <label for="pr-file">File Excel permintaan <span class="pr-opt">kolom nama barang + qty, header bebas</span></label>
          <input type="file" id="pr-file" accept=".xlsx,.xls"/>
        </div>
      </div>
      <div id="pr-ss-wrap" style="display:none;">
        <div class="pr-field">
          <label for="pr-ss-file">Screenshot permintaan <span class="pr-opt">foto atau screenshot chat WA, dll</span></label>
          <input type="file" id="pr-ss-file" accept="image/*"/>
        </div>
        <div class="pr-ss-run">
          <button id="pr-ss-run-btn" type="button" class="pr-cancel"><i class="ti ti-scan"></i> Baca teks dari gambar</button>
          <div id="pr-ss-status" class="pr-ss-status"></div>
        </div>
        <div class="pr-hint">Cocok buat screenshot chat atau list sederhana. Untuk tabel padat (banyak kolom), hasil OCR sering berantakan, lebih cepat ketik manual di tab Paste teks. Hasil OCR muncul di tab Paste teks untuk dicek dulu sebelum disimpan.</div>
      </div>

      <div class="pr-actions">
        <button class="pr-cancel" id="pr-cancel-btn-2">Batal</button>
        <button class="pr-primary" id="pr-submit-btn">Lanjut: review item <i class="ti ti-arrow-right"></i></button>
      </div>
    </div>

    <!-- Step 2: Review item hasil parse — cek/edit sebelum benar-benar disimpan -->
    <div id="pr-review-wrap" style="display:none;">
      <div class="pr-review-box">
        <div class="pr-review-info" id="pr-review-info">item terbaca — cek dan lengkapi sebelum disimpan</div>
        <div class="pr-rv-panel">
          <div class="pr-rv-defrow">
            <span class="pr-rv-lbl" id="pr-rv-def-lbl">Jenis default</span>
            <div id="pr-rv-default"></div>
            <span class="pr-rv-hint">Mengisi baris yang belum diatur. Pilihan per baris selalu menang.</span>
          </div>
          <div class="pr-rv-note pr-rv-note--sug" id="pr-rv-sugrow" hidden>
            <i class="ti ti-wand" aria-hidden="true"></i>
            <span id="pr-rv-sug-text"></span>
            <button type="button" class="pr-rv-linkbtn" id="pr-rv-accept-all">Terima semua usulan</button>
          </div>
          <div class="pr-rv-note pr-rv-note--warn" id="pr-rv-warn" hidden>
            <i class="ti ti-alert-triangle" aria-hidden="true"></i>
            <span id="pr-rv-warn-text"></span>
            <button type="button" class="pr-rv-linkbtn" id="pr-rv-jump">Lompat ke yang belum</button>
          </div>
        </div>
        <div class="pr-rv-sticky">
          <div class="pr-rv-filterrow">
            <div class="pr-seg pr-seg--filter" id="pr-rv-filter" role="group" aria-label="Tampilkan item"></div>
            <input type="text" class="pr-rv-search" id="pr-rv-search" placeholder="Cari item…" aria-label="Cari item" autocomplete="off"/>
            <div class="pr-rv-note pr-rv-note--undo" id="pr-rv-undo" hidden>
              <span id="pr-rv-undo-text"></span>
              <button type="button" class="pr-rv-linkbtn" id="pr-rv-undo-btn">Urungkan</button>
            </div>
          </div>
          <div class="pr-review-head">
            <button type="button" class="pr-rv-check" id="pr-rv-checkall" role="checkbox" aria-checked="false" aria-label="Pilih semua yang tampil"></button>
            <span>Item diminta</span><span>Qty</span><span>Pagu satuan</span><span>Jenis</span><span></span>
          </div>
        </div>
        <div class="pr-review-list" id="pr-review-rows"></div>
        <button class="pr-review-add-btn" id="pr-review-add-btn" type="button"><i class="ti ti-plus"></i>Tambah baris manual</button>
        <div class="pr-rv-bar" id="pr-rv-bar" role="region" aria-label="Aksi untuk item terpilih" hidden>
          <span class="pr-rv-bar-n" id="pr-rv-bar-n">0 dipilih</span>
          <div id="pr-rv-bar-seg"></div>
          <button type="button" class="pr-rv-linkbtn" id="pr-rv-filldown" title="Salin jenis baris aktif ke baris kosong di bawahnya (f)">Isi ke bawah</button>
          <button type="button" class="pr-rv-linkbtn" id="pr-rv-clearsel">Batal pilih</button>
        </div>
        <div class="pr-rv-live" id="pr-rv-live" aria-live="polite" role="status"></div>
      </div>
      <div class="pr-actions pr-actions-review">
        <!-- Pencocokan produk TIDAK lagi dikerjakan di modal ini: setelah disimpan, usulannya muncul di Kebutuhan RS. -->
        <div class="pr-am-opt" id="pr-am-opt" title="Setelah disimpan, usulan produk per item muncul di Kebutuhan RS. Tidak ada yang dipasang otomatis — kamu yang memutuskan.">
          <div class="pref-switch on" id="pr-am-switch" role="switch" aria-checked="true" aria-labelledby="pr-am-opt-label" tabindex="0"><div class="knob"></div></div>
          <span class="pr-am-opt-label" id="pr-am-opt-label">Cocokkan setelah disimpan</span>
        </div>
        <button class="pr-cancel" id="pr-review-back-btn" type="button">Kembali edit</button>
        <button class="pr-primary" id="pr-review-save-btn" type="button">Simpan &amp; mulai sesi</button>
      </div>
    </div>
    </div><!-- /pr-scroll -->
  </div>
</div>


<div class="modal-overlay" id="lampiran-modal">
  <!-- Kerangka: .lp-head diam di atas (judul, ringkasan, tombol tutup), .lp-body yang scroll.
       Dulu seluruh kotak yang scroll, jadi judul + tombol tutup ikut hilang dan header tabel
       yang sticky menimpa garis aksen brand di tepi atas modal. -->
  <div class="modal-box lp-box" role="dialog" aria-modal="true" aria-labelledby="lampiran-title">
    <div class="lp-head" id="lampiran-head">
      <div class="lp-head-main">
        <span class="lp-brand" id="lampiran-brand" hidden></span>
        <div class="modal-title lp-title" id="lampiran-title">Lampiran Produk</div>
        <div class="lp-sub" id="lampiran-sub" hidden></div>
      </div>
      <div class="lp-head-actions">
        <!-- Cuma dipakai buat item SET — toggle antara "Rincian Set" (default)
             dan mode cari/upload PDF manual. Teks & aksi tombol ini diganti
             dinamis dari JS (lihat openLampiranModal/runPdfLookupFlow di
             konversian.js), disembunyikan total buat item non-SET. -->
        <button id="lampiran-toggle-btn" style="display:none;border:1px solid var(--border-strong);background:var(--surface-2);color:var(--text-secondary);font-size:12px;font-weight:500;padding:6px 12px;border-radius:20px;cursor:pointer;white-space:nowrap"></button>
        <button id="lampiran-ganti-btn" style="display:none;border:1px solid var(--accent-text);background:var(--accent-bg);color:var(--accent-text);font-size:12px;font-weight:500;padding:6px 12px;border-radius:20px;cursor:pointer;white-space:nowrap">Ganti Lampiran</button>
        <button id="lampiran-close" aria-label="Tutup" style="border:none;background:none;font-size:20px;cursor:pointer;color:var(--text-muted);line-height:1">&times;</button>
      </div>
    </div>
    <div class="lp-body" id="lampiran-body">
    <div id="lampiran-status" style="font-size:13px;color:var(--text-muted);padding:24px 0;text-align:center">Memuat lampiran…</div>
    <!-- Tabel rincian isi set + gambar — default view buat item tipe SET,
         dibangun on-the-fly dari get_set_items (sama sumber data yg dipakai
         sheet per-set di export Excel), BUKAN PDF beneran. -->
    <div id="lampiran-set-rincian" style="display:none;margin-bottom:14px"></div>
    <div id="lampiran-picker" style="display:none;margin-bottom:14px">
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px">PDF tidak ketemu otomatis. Cari & klik file brosur yang sudah ada di bucket:</div>
      <input type="text" id="lampiran-search-input" placeholder="Ketik untuk cari nama file PDF…" style="width:100%;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:13px"/>
      <div id="lampiran-suggest-list" style="margin-top:6px;max-height:220px;overflow-y:auto;border:1px solid var(--border);border-radius:8px;display:none"></div>
      <div class="dropzone-divider">atau</div>
      <div id="lampiran-dropzone" class="dropzone">
        <input type="file" id="lampiran-file-input" accept="application/pdf,.pdf" hidden/>
        <i class="ti ti-cloud-upload dropzone-icon"></i>
        <div class="dropzone-text">Seret &amp; taruh file brosur (PDF) di sini,<br/>atau <span class="dropzone-browse">klik untuk pilih file</span></div>
        <div class="dropzone-sub">Cocok buat brosur yang didapat dari WA, email, atau HP — tinggal unggah langsung, gak perlu ada di bucket dulu.</div>
      </div>
      <div id="lampiran-upload-status" class="dropzone-status" style="display:none"></div>
    </div>
    <div id="lampiran-save-row" style="display:none;margin-bottom:14px;padding:10px;background:var(--surface-2);border-radius:8px;display:flex;align-items:center;justify-content:space-between;gap:10px">
      <span style="font-size:12px;color:var(--text-muted)">File yang dipilih otomatis dipasang ke produk ini (dipakai Export &amp; SPH). Klik Simpan hanya kalau gagal.</span>
      <button id="lampiran-save-btn" style="font-size:12px;padding:6px 12px;border-radius:8px;border:none;background:var(--success);color:#fff;cursor:pointer;white-space:nowrap">Simpan</button>
    </div>
    <div id="lampiran-pages" style="display:flex;flex-direction:column;gap:14px"></div>
    </div><!-- /lp-body -->
  </div>
</div>

<div class="modal-overlay" id="dictionary-modal">
  <div class="modal-box dict-modal-box" role="dialog" aria-modal="true" aria-labelledby="dict-modal-title">
    <div class="dict-modal-head">
      <div class="modal-title" id="dict-modal-title">Istilah</div>
      <button id="dict-modal-close" class="modal-close" type="button" aria-label="Tutup">&times;</button>
    </div>
    <div class="modal-sub dict-modal-sub" id="dict-modal-sub">Produk yang pernah dipilih untuk istilah ini, dari yang paling sering.</div>
    <div id="dict-modal-loading" class="dict-loading" style="display:none" role="status"><i class="ti ti-loader-2"></i> Memuat detail…</div>
    <div id="dict-modal-error" class="dict-error" style="display:none"></div>
    <div id="dict-modal-list"></div>

    <div id="dict-modal-add-wrap" class="dict-modal-section">
      <div class="dict-modal-section-title">Hubungkan produk lain</div>
      <input id="dict-modal-add-input" class="dict-modal-input" type="text" placeholder="Cari kode atau nama produk" aria-label="Cari produk untuk dihubungkan" autocomplete="off"/>
      <div id="dict-modal-add-results" class="dict-add-results" style="display:none"></div>
    </div>

    <div id="dict-modal-hidden-wrap" class="dict-modal-section" style="display:none">
      <div class="dict-modal-section-title">Disembunyikan karena kurang akurat</div>
      <div id="dict-modal-hidden-list"></div>
    </div>
  </div>
</div>

<div class="modal-overlay" id="dict-new-modal">
  <div class="modal-box dict-new-box" role="dialog" aria-modal="true" aria-labelledby="dict-new-title">
    <div class="modal-title" id="dict-new-title">Tambah istilah</div>
    <div class="modal-sub dict-modal-sub">Istilah customer yang dicatat manual. Belum tentu pernah muncul di histori konversi.</div>
    <input id="dict-new-input" class="dict-modal-input" type="text" placeholder="Contoh: gunting jaringan" aria-label="Istilah customer" autocomplete="off"/>
    <div id="dict-new-error" class="dict-error" style="display:none"></div>
    <div class="dict-new-actions">
      <button id="dict-new-cancel" class="conv-btn-secondary" type="button">Batal</button>
      <button id="dict-new-ok" class="conv-btn-primary" type="button">Lanjut pilih produk</button>
    </div>
  </div>
</div>

<div class="modal-overlay" id="gambar-modal">
  <div class="modal-box" style="width:auto;max-width:90vw;padding:20px 20px 16px;text-align:center">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px">
      <div class="modal-title" id="gambar-title" style="margin:0;text-align:left">Gambar Produk</div>
      <div style="display:flex;align-items:center;gap:8px">
        <button id="gambar-ganti-btn" class="modal-ganti-btn" style="display:none">Ganti Gambar</button>
        <button id="gambar-close" style="border:none;background:none;font-size:20px;cursor:pointer;color:var(--text-muted);line-height:1;flex-shrink:0">&times;</button>
      </div>
    </div>
    <div id="gambar-body" style="min-width:220px;max-width:70vw;max-height:70vh;display:flex;align-items:center;justify-content:center">
      <div id="gambar-status" style="font-size:13px;color:var(--text-muted);padding:24px 0">Memuat gambar…</div>
      <img id="gambar-img" src="" alt="Gambar produk" style="display:none;max-width:100%;max-height:70vh;object-fit:contain;border-radius:8px;border:1px solid var(--border)"/>
      <div id="gambar-dropzone" class="dropzone" style="display:none;width:280px">
        <input type="file" id="gambar-file-input" accept="image/*" hidden/>
        <i class="ti ti-cloud-upload dropzone-icon"></i>
        <div class="dropzone-text">Seret &amp; taruh gambar produk di sini,<br/>tempel (Ctrl+V), atau <span class="dropzone-browse">klik untuk pilih file</span></div>
        <div class="dropzone-sub">Foto dari WA, HP, atau folder — atau tinggal copy gambar terus paste (Ctrl+V) di sini, langsung diunggah jadi gambar produk ini.</div>
      </div>
    </div>
    <div id="gambar-meta" class="gambar-meta" hidden></div>
    <button id="gambar-batal-btn" class="modal-ganti-btn" style="display:none;margin-top:10px">← Batal, pakai gambar saat ini</button>
    <div id="gambar-upload-status" class="dropzone-status" style="display:none"></div>
  </div>
</div>

<!-- MODAL LIGHTBOX REFERENSI SCREENSHOT PERMINTAAN RS: nampilin screenshot asli
     yang di-OCR, buat dicek balik kalau hasil parsing meleset. Gambarnya cuma
     hidup di memory tab ini (object URL) — gak pernah diupload ke server. -->
<div class="modal-overlay" id="ss-ref-modal">
  <div class="modal-box" style="width:auto;max-width:92vw;padding:16px 16px 12px;text-align:center">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px">
      <div class="modal-title" id="ss-ref-title" style="margin:0;text-align:left">Referensi Screenshot</div>
      <button id="ss-ref-close" style="border:none;background:none;font-size:20px;cursor:pointer;color:var(--text-muted);line-height:1;flex-shrink:0">&times;</button>
    </div>
    <div style="display:flex;align-items:center;justify-content:center;gap:8px">
      <button id="ss-ref-prev" class="kb-collapse-btn" type="button" title="Sebelumnya" style="flex-shrink:0"><i class="ti ti-chevron-left"></i></button>
      <img id="ss-ref-img" src="" alt="Screenshot permintaan RS" style="max-width:78vw;max-height:72vh;border-radius:8px;border:1px solid var(--border);background:var(--surface-2)"/>
      <button id="ss-ref-next" class="kb-collapse-btn" type="button" title="Berikutnya" style="flex-shrink:0"><i class="ti ti-chevron-right"></i></button>
    </div>
    <div id="ss-ref-counter" style="font-size:11.5px;color:var(--text-muted);margin-top:8px"></div>
    <div style="font-size:11px;color:var(--text-muted);margin-top:4px">Referensi ini cuma tersimpan selama tab ini kebuka — ilang kalau ditutup/direfresh, gak diunggah ke server.</div>
  </div>
</div>


<!-- Hidden feature: ketik /linkpalsugas di search box untuk munculin modal ini -->
<div class="modal-overlay" id="linkgen-modal">
  <div class="modal-box" style="width:94vw;max-width:980px;max-height:86vh;overflow-y:auto;text-align:left;padding:22px 26px">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
      <div class="modal-title" style="margin:0">Generator Link Katalog</div>
      <button id="linkgen-close" style="border:none;background:none;font-size:20px;cursor:pointer;color:var(--text-muted);line-height:1">&times;</button>
    </div>
    <div class="modal-sub" style="margin-bottom:14px">Tempel deskripsi produk (1 baris = 1 produk), generate link, lalu attach otomatis ke produk yang cocok.</div>

    <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <input type="text" id="linkgen-base" value="https://katalog.inaproc.id/pionir-nusantara-manufacturing/" style="flex:2;min-width:220px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:12.5px;font-family:var(--mono);background:var(--surface);color:var(--text)">
      <input type="text" id="linkgen-prefix" value="robust-" style="flex:1;min-width:90px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:12.5px;font-family:var(--mono);background:var(--surface);color:var(--text)">
    </div>

    <textarea id="linkgen-input" placeholder="DISSECT. SCISSORS, BL/BL, CVD., 15.5 CM&#10;TC-DISSECT SCISSORS, DEBAKEY, 17,5 CM" style="width:100%;min-height:110px;padding:10px;border:1px solid var(--border);border-radius:8px;font-size:12.5px;font-family:var(--mono);background:var(--surface);color:var(--text);resize:vertical;line-height:1.5"></textarea>

    <div style="display:flex;gap:8px;align-items:center;margin:10px 0 14px;flex-wrap:wrap">
      <button id="linkgen-generate-btn" style="background:var(--accent);color:#fff;border:none;padding:8px 16px;border-radius:8px;font-size:12.5px;font-weight:600;cursor:pointer">Generate</button>
      <button id="linkgen-copy-btn" style="background:var(--accent-bg);color:var(--accent-text);border:1px solid var(--accent-text);padding:8px 16px;border-radius:8px;font-size:12.5px;font-weight:600;cursor:pointer">Copy semua (TSV)</button>
      <button id="linkgen-attach-btn" disabled style="background:var(--success-bg,#e8f5e9);color:var(--success-text,#2e7d32);border:1px solid var(--success-text,#2e7d32);padding:8px 16px;border-radius:8px;font-size:12.5px;font-weight:600;cursor:pointer;opacity:.5">Attach ke produk</button>
      <span id="linkgen-count" style="font-size:11.5px;color:var(--text-muted)"></span>
    </div>

    <div id="linkgen-output"></div>
  </div>
</div>


<!-- SETTINGS / PREFERENSI: dirancang extensible — daftar setting dirender dari
     SETTINGS_SCHEMA di JS, jadi nambah setting baru nanti gak perlu ubah HTML. -->
<div class="modal-overlay" id="settings-modal">
  <div class="modal-box" style="width:90vw;max-width:520px;max-height:90vh;overflow-y:auto;padding:22px 24px;text-align:left">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
      <div class="modal-title" style="margin:0"><i class="ti ti-settings"></i> Preferensi</div>
      <button id="settings-modal-close" style="border:none;background:none;font-size:20px;cursor:pointer;color:var(--text-muted);line-height:1">&times;</button>
    </div>
    <div class="modal-sub" style="margin-bottom:6px">Atur tampilan dan perilaku workspace sesuai kebiasaan kerja kamu.</div>
    <div id="settings-list" class="pref-list"></div>
  </div>
</div>

<div class="modal-overlay" id="confirm-modal">
  <div class="modal-box" style="width:90vw;max-width:420px;padding:24px 26px;text-align:left">
    <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:18px">
      <div id="confirm-modal-icon" style="width:38px;height:38px;border-radius:10px;background:var(--warn-soft);color:var(--warn-text);display:flex;align-items:center;justify-content:center;font-size:19px;flex-shrink:0">
        <i class="ti ti-alert-circle"></i>
      </div>
      <div style="flex:1">
        <div class="modal-title" id="confirm-modal-title" style="margin-bottom:6px">Konfirmasi</div>
        <div id="confirm-modal-text" style="font-size:13px;color:var(--text-secondary);line-height:1.5"></div>
      </div>
    </div>
    <div class="record-actions">
      <button id="confirm-modal-cancel" style="background:var(--surface-2);color:var(--text-secondary)">Batal</button>
      <button id="confirm-modal-ok" style="background:var(--accent);color:#fff">Ya, Lanjutkan</button>
    </div>
  </div>
</div>

<!-- MODAL NAMA SECTION: pengganti prompt()/window.confirm() bawaan browser buat
     tambah/rename/hapus section Kebutuhan RS. Satu modal dipakai untuk 2 mode
     (tambah/rename) — bedanya cuma title/sub/initial-value/submit-label, di-set
     dari JS (lihat showSectionNameModal di dictionary.js), sama pola-nya kayak
     showConfirmModal yang generic-purpose. -->
<div class="modal-overlay" id="section-name-modal">
  <div class="modal-box" style="width:90vw;max-width:400px;padding:24px 26px;text-align:left">
    <div class="modal-title" id="section-name-modal-title" style="margin-bottom:6px">Tambah Section</div>
    <div class="modal-sub" id="section-name-modal-sub" style="margin:0 0 14px">Section = 1 sheet di Excel RS — mis. nama ruangan atau kategori barang.</div>
    <input type="text" id="section-name-modal-input" maxlength="60" placeholder="mis. Ruang OK, Radiologi, Farmasi"
      style="width:100%;padding:9px 12px;border:1px solid var(--border-strong);border-radius:8px;font-size:13px;font-family:inherit;background:var(--surface);color:var(--text);outline:none"/>
    <div id="section-name-modal-error" style="display:none;color:var(--danger);font-size:11.5px;margin-top:6px"></div>
    <div class="record-actions" style="margin-top:18px">
      <button id="section-name-modal-cancel" style="background:var(--surface-2);color:var(--text-secondary)">Batal</button>
      <button id="section-name-modal-ok" style="background:var(--accent);color:#fff">Simpan</button>
    </div>
  </div>
</div>


<!-- HARUS ada SEBELUM <script src="konversian.js">: konversian.js nangkep
     document.getElementById('toast-container') di baris paling atas file
     (top-level const, cuma dijalankan sekali). Kalau div ini nongol SETELAH
     script tag-nya, browser belum sempet parse elemen ini pas konversian.js
     jalan → toastContainer selamanya null → showToast() manapun di seluruh
     app crash diam-diam (termasuk toast peringatan yang harusnya kasih tau
     kenapa "Simpan ke Drive" gak jalan-jalan). -->
<div id="toast-container"></div>

</div><!-- /#app-root -->
`;