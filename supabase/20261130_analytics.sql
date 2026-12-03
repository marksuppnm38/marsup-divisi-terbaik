-- ════════════════════════════════════════════════════════════════════════════════════════
-- 20261130_analytics.sql : modul "Analytics & Trends" (Fase 1). Satu paste, satu run.
-- Atomik: begin; ... commit; (gagal = tidak ada yang setengah jadi). Rollback: 20261130_analytics_ROLLBACK.sql
-- Cek hasil: 20261130_analytics_CEK.sql (SATU statement, SATU dump).
--
-- STATUS: BELUM DIJALANKAN / BELUM TERUJI di DB (penulis tanpa akses DB). Semua yang bukan fakta
-- terukur di plan v2 ditandai ASUMSI di bawah. Bila ada error kolom/tipe, kirim pesan errornya saja.
--
-- ASUMSI (dicek ulang oleh _CEK.sql cabang CEK13):
--  A1. permintaan_rs punya kolom `nama_rs` dan `pic_sales` (plan hanya menyebut `tanggal`, `sesi_id`).
--      RS dihitung distinct lewat upper(btrim(nama_rs)) karena id RS tidak disebut di plan.
--  A2. permintaan_item_produk.item_id bertipe sama dengan permintaan_item.id (bigint).
--  A3. permintaan_item.konteks_minta bernilai 'SET' / 'INSTRUMENT' / 'UNIT' (filter p_konteks, tidak peka huruf besar).
--      Nilai aslinya ditampilkan _CEK.sql (CEK14).
--  A4. produk.kategori bisa di-cast ke text; produk_varian paling banyak satu `inti` per produk
--      (bila lebih, diambil min(inti) berurutan abjad).
--  A5. produk_harga.produk_id bertipe sama dengan produk.id (bigint).
--  A6. sesi_konversi punya `nama_rs`, `project_id`, `status`, `hasil_order`, `klik_ekat_items`, `updated_at`.
--      klik_ekat_items tipenya tidak diketahui: dicocokkan sebagai teks (position(kode in items::text)).
--  A7. sales_alias(alias, sales_id) dan sales(id, nama) (pola leaderboard, plan §2.7); alias unik (limit 1).
--  A8. orderan_lintas_entitas punya `channel`, `customer_po_date`, `pnm_code`, `product_description`, `qty`,
--      `entitas`, `customers`, `status`, `hilang_dari_sheet_at`.
--  A9. konversi_project_klik.pinned_sesi_id bertipe sama dengan sesi_konversi.id (uuid).
--
-- KONFIRMASI JAMAL (dua inferensi, jangan dipercaya sebelum dikonfirmasi; dihitung di _CEK.sql CEK10):
--  K1. `DONE PRODUKSI` (13 baris) = produksi selesai, belum terkirim  → kelas `proses` (ikut qty dipesan).
--  K2. `RMP-... REV.n` tanpa awalan DARI/REV ==> (17 baris) = bentuk lain baris pengganti revisi → kelas `pindahan`.
--  (Tafsir umum §2.9 juga masih inferensi: ANULIR/CANCEL = batal, REV ==> = revisi lama, DARI RMP = pindahan hidup.)
-- ════════════════════════════════════════════════════════════════════════════════════════

begin;

-- ── 1. Normalisasi teks: SATU-SATUNYA tempat normalisasi (lowercase, buang kurung/harga/ukuran/angka/qty, dst) ──
create or replace function public.analytics_norm_teks(p_teks text)
returns text
language plpgsql immutable parallel safe
set search_path to 'public','pg_temp'
as $$
declare t text := lower(coalesce(p_teks, ''));
begin
  t := regexp_replace(t, '\([^)]*\)', ' ', 'g');                                              -- isi kurung
  t := regexp_replace(t, '\m[0-9]+([.,][0-9]+)?\s*(jt|juta|rb|ribu)\M', ' ', 'g');            -- harga tertulis di teks
  t := regexp_replace(t, '@\s*[0-9]+', ' ', 'g');                                             -- "@ 432"
  t := regexp_replace(t, '\m[0-9]+([.,][0-9]+)?\s*(x\s*[0-9]+([.,][0-9]+)?\s*)?(cm|mm|inch|inchi)\M', ' ', 'g'); -- ukuran
  t := regexp_replace(t, '\m[0-9]+([.,][0-9]+)?\M', ' ', 'g');                                -- angka lepas (qty, ukuran)
  t := regexp_replace(t, '[^a-z ]+', ' ', 'g');                                               -- titik/strip/garis miring/sisa angka
  t := regexp_replace(t, '\m(pcs|pc|pce|buah|bh|ea)\M', ' ', 'g');                            -- satuan
  t := regexp_replace(t, '\m(cm|mm|inch|inchi)\M', ' ', 'g');                                 -- sisa satuan ukuran
  t := regexp_replace(t, '\minstr\M', 'instrument', 'g');                                     -- INSTR → INSTRUMENT
  t := regexp_replace(t, '\m(w|with|dengan|dgn)\M', ' ', 'g');                                -- "W/ BUTTON" = "BUTTON"
  return btrim(regexp_replace(t, '\s+', ' ', 'g'));
end $$;

-- ── 2. Kanon sales (pola leaderboard §2.7): alias → sales.nama, jatuh ke teks mentah ──
create or replace function private.analytics_sales(p_pic text)
returns text language sql stable security definer set search_path to 'public'
as $$
  select coalesce(
    (select s.nama from public.sales_alias a join public.sales s on s.id = a.sales_id
      where upper(btrim(a.alias)) = upper(btrim(p_pic)) limit 1),
    nullif(btrim(p_pic), ''));
$$;

-- ── 3. Produk → keluarga (inti), satu baris per kode ternormalisasi ──
create or replace view private.v_produk_keluarga as
select public.fn_norm_kode(p.kode_produk)                        as kn,
       min(p.kode_produk)                                        as kode_produk,
       min(p.tipe)::text                                         as tipe,
       coalesce(nullif(public.analytics_norm_teks(min(pv.inti)), ''),
                lower(nullif(btrim(min(p.kategori::text)), ''))) as fam      -- UNIT (tanpa varian) → kategori
from public.produk p
left join public.produk_varian pv on pv.produk_id = p.id
group by public.fn_norm_kode(p.kode_produk);

-- ── 4. Fakta permintaan per item (kelas, keluarga 4 level, sebab) ──
create or replace view private.v_fact_permintaan_item as
with last_log as (
  select distinct on (item_id) item_id::bigint as item_id, reason_key, family, created_at as log_at
  from public.automatch_log where item_id ~ '^\d+$'
  order by item_id, created_at desc, id desc),
link_src as (   -- kunci tautan = kode_produk (produk_id NULL 100%, Q7a). Dua sumber, dedup lewat union
  select i.id as item_id, i.matched_kode_produk as kode
    from public.permintaan_item i where i.matched_kode_produk is not null
  union
  select ip.item_id, ip.kode_produk from public.permintaan_item_produk ip where ip.kode_produk is not null),
link_n as (
  select item_id, count(distinct public.fn_norm_kode(kode)) as n from link_src group by item_id),
link_fam as (   -- inti mayoritas dari produk yang tertaut (level 1)
  select distinct on (item_id) item_id, fam from (
    select ls.item_id, pr.fam, count(*) as c
    from link_src ls join private.v_produk_keluarga pr on pr.kn = public.fn_norm_kode(ls.kode)
    where pr.fam is not null group by 1, 2) x
  order by item_id, c desc, fam),
log_exact as (  -- level 2a: family = kode produk penuh
  select ll.item_id, pr.fam from last_log ll
  join private.v_produk_keluarga pr on pr.kn = public.fn_norm_kode(ll.family) where pr.fam is not null),
root_cnt as (   -- level 2b: family = akar keluarga; pembatas strip (bukan like 'x%': U28 menangkap U280)
  select f.family, pr.fam, count(*) as c
  from (select distinct family from last_log where family is not null) f
  join private.v_produk_keluarga pr on starts_with(pr.kn, public.fn_norm_kode(f.family) || '-')
  where pr.fam is not null group by 1, 2),
log_root as (select distinct on (family) family, fam from root_cnt order by family, c desc, fam),
base as (
  select i.id as item_id, i.permintaan_id, r.tanggal,
         date_trunc('month', r.tanggal)::date as bulan,
         r.nama_rs, upper(btrim(r.nama_rs)) as rs_key,
         private.analytics_sales(r.pic_sales) as pic_sales,
         i.raw_text, public.analytics_norm_teks(i.raw_text) as teks_norm,
         coalesce(i.qty_diminta, 1)::numeric as qty, (i.qty_diminta is not null) as qty_known,
         i.konteks_minta as konteks, i.status, i.pagu_satuan,
         case when i.status = 'TERPENUHI' then 'terpenuhi'
              when i.status = 'TIDAK_TERPENUHI' then 'miss'
              when i.status = 'PENDING' and s.status = 'selesai' then 'miss'
              when i.status = 'PENDING' then 'belum_diproses'
              else 'status_lain' end as kelas,     -- 'status_lain' harus 0 (CEK01)
         l.reason_key, l.log_at,
         coalesce(ln.n, 0)::int as produk_terhubung_n,
         lf.fam as fam1, coalesce(le.fam, lr.fam) as fam2
  from public.permintaan_item i
  join public.permintaan_rs r on r.id = i.permintaan_id
  left join public.sesi_konversi s on s.id = r.sesi_id
  left join last_log l  on l.item_id  = i.id
  left join link_n ln   on ln.item_id = i.id
  left join link_fam lf on lf.item_id = i.id
  left join log_exact le on le.item_id = i.id
  left join log_root lr  on lr.family = l.family
  where coalesce(i.is_junk, false) = false),
belajar as (    -- level 3: teks_norm yang sama pernah bertaut → inti mayoritasnya (nol input manual)
  select distinct on (teks_norm) teks_norm, fam from (
    select teks_norm, fam1 as fam, count(*) as c from base
    where fam1 is not null and teks_norm <> '' group by 1, 2) x
  order by teks_norm, c desc, fam)
select b.item_id, b.permintaan_id, b.tanggal, b.bulan, b.nama_rs, b.rs_key, b.pic_sales,
       b.raw_text, b.teks_norm, b.qty, b.qty_known, b.konteks, b.status, b.kelas,
       coalesce(b.fam1, b.fam2, bl.fam, nullif(b.teks_norm, ''), '(tanpa teks)') as keluarga,
       case when b.fam1 is not null then 'tautan'
            when b.fam2 is not null then 'log'
            when bl.fam is not null then 'belajar'
            else 'teks' end as keluarga_sumber,
       case when b.reason_key is null then 'tanpa_log'
            when b.reason_key = 'tak_dikenal' then 'kamus'
            when b.reason_key = 'tak_ketemu'  then 'katalog'
            when b.reason_key in ('lain_brand','beda_brand') then 'lain_brand'
            when b.reason_key in ('belum_siap','diblokir','firm_belum_dicek') then 'belum_firm'
            when b.reason_key in ('konteks_beda','atribut_beda','ukuran_beda','ukuran_seri','ukuran_dekat') then 'spesifikasi'
            when b.reason_key = 'ambigu' then 'ambigu'
            when b.reason_key in ('padanan_prosedur','hanya_katalog','riwayat_kuat','perkiraan','nama_persis','audit_acak') then 'ada_usulan'
            when b.reason_key = 'error' then 'error'
            else 'lainnya' end as sebab,   -- key di luar daftar jatuh ke 'lainnya' (terlihat di CEK02/CEK03), tidak dibuang diam-diam
       case when b.reason_key is null then 'tanpa_log' else 'log' end as sebab_sumber,
       b.reason_key, b.log_at, b.pagu_satuan, b.produk_terhubung_n
from base b left join belajar bl on bl.teks_norm = b.teks_norm;

-- ── 5. Fakta order aktif + status_kelas (§2.9). Regex: JANGAN \b (backspace di Postgres); pakai (\s|$) / \y ──
-- Qty "dipesan" = terkirim + proses + pindahan. batal dan revisi_lama dikeluarkan. flag_cancel_revisi TIDAK dipakai (0 terisi).
create or replace view private.v_fact_order as
select o.customer_po_date                         as tanggal,
       date_trunc('month', o.customer_po_date)::date as bulan,
       o.channel, o.entitas, o.customers, o.pnm_code, o.product_description,
       public.fn_norm_kode(o.pnm_code)            as kode_norm,
       pr.tipe,
       coalesce(pr.fam, nullif(public.analytics_norm_teks(o.product_description), ''), '(tanpa deskripsi)') as keluarga,
       case when pr.fam is not null then 'kode' else 'teks' end as keluarga_sumber,
       coalesce(o.qty, 0)::numeric                as qty,
       o.status,
       k.status_kelas,
       (k.status_kelas in ('terkirim','proses','pindahan'))                          as dipesan,
       case when k.status_kelas in ('terkirim','proses','pindahan') then coalesce(o.qty, 0)::numeric else 0 end as qty_dipesan
from public.orderan_lintas_entitas o
cross join lateral (select case
    when o.status ~* '^\s*TERKIRIM'                              then 'terkirim'
    when o.status ~* '^\s*(ORDER RAW|PROSES|DONE PRODUKSI)'      then 'proses'        -- K1 (konfirmasi Jamal): DONE PRODUKSI → proses
    when o.status ~* '^\s*(DARI(\s|$)|RMP-)'                     then 'pindahan'      -- K2 (konfirmasi Jamal): RMP-... REV.n → pindahan
    when o.status ~* '^\s*(ANULIR|CANCEL)'                       then 'batal'
    when o.status ~* '^\s*(REV|REVISI)\s*='                      then 'revisi_lama'
    else 'lainnya' end as status_kelas) k
left join private.v_produk_keluarga pr on pr.kn = public.fn_norm_kode(o.pnm_code)
where o.hilang_dari_sheet_at is null;

-- ════════════════════════ 6. RPC (dua lapis: private = logika, public = guard) ════════════════════════
-- Filter umum permintaan: tanggal (p_dari/p_sampai) dan konteks (p_konteks, asumsi A3).

-- 6.1 Demand: ranking keluarga menurut JUMLAH RS distinct (bukan qty saja), plus tren per bulan.
create or replace function private.get_analytics_demand(p_dari date default null, p_sampai date default null, p_konteks text default null)
returns json language sql stable security definer set search_path to 'public' as $$
  with f as (
    select * from private.v_fact_permintaan_item f
    where (p_dari is null or f.tanggal >= p_dari) and (p_sampai is null or f.tanggal <= p_sampai)
      and (p_konteks is null or upper(f.konteks) = upper(p_konteks))),
  agg as (
    select keluarga, count(*) as n_item, count(distinct permintaan_id) as n_permintaan, count(distinct rs_key) as n_rs,
           sum(qty) as qty,
           count(*) filter (where kelas = 'terpenuhi')      as n_terpenuhi,
           count(*) filter (where kelas = 'miss')           as n_miss,
           count(*) filter (where kelas = 'belum_diproses') as n_belum_diproses
    from f group by keluarga),
  top as (select * from agg order by n_rs desc, n_permintaan desc, qty desc, keluarga limit 100),
  tren as (
    select keluarga, bulan, count(distinct rs_key) as n_rs, sum(qty) as qty
    from f where keluarga in (select keluarga from top) group by 1, 2)
  select coalesce(json_agg(json_build_object(
           'keluarga', t.keluarga, 'n_rs', t.n_rs, 'n_permintaan', t.n_permintaan, 'n_item', t.n_item, 'qty', t.qty,
           'n_terpenuhi', t.n_terpenuhi, 'n_miss', t.n_miss, 'n_belum_diproses', t.n_belum_diproses,
           'tren', (select coalesce(json_agg(json_build_object('bulan', r.bulan, 'n_rs', r.n_rs, 'qty', r.qty) order by r.bulan), '[]'::json)
                    from tren r where r.keluarga = t.keluarga))
         order by t.n_rs desc, t.n_permintaan desc, t.qty desc, t.keluarga), '[]'::json)
  from top t;
$$;

-- 6.2 Miss per sebab. belum_diproses TERPISAH (bukan miss). tanpa_log ditampilkan apa adanya (log baru ada sejak 19 Nov 2026).
create or replace function private.get_analytics_miss_ringkas(p_dari date default null, p_sampai date default null, p_konteks text default null)
returns json language sql stable security definer set search_path to 'public' as $$
  with f as (
    select * from private.v_fact_permintaan_item f
    where (p_dari is null or f.tanggal >= p_dari) and (p_sampai is null or f.tanggal <= p_sampai)
      and (p_konteks is null or upper(f.konteks) = upper(p_konteks))),
  kls as (select kelas, count(*) as n_item, sum(qty) as qty from f group by 1),
  sb as (select sebab, count(*) as n_item, count(distinct keluarga) as n_keluarga, sum(qty) as qty from f where kelas = 'miss' group by 1),
  kl as (select sebab, keluarga, count(*) as n_item, count(distinct rs_key) as n_rs, sum(qty) as qty
         from f where kelas = 'miss' group by 1, 2 order by 3 desc, 2 limit 300)
  select json_build_object(
    'per_kelas', (select coalesce(json_agg(json_build_object('kelas', kelas, 'n_item', n_item, 'qty', qty)), '[]'::json) from kls),
    'per_sebab', (select coalesce(json_agg(json_build_object('sebab', sebab, 'n_item', n_item, 'n_keluarga', n_keluarga, 'qty', qty) order by n_item desc), '[]'::json) from sb),
    'baris',     (select coalesce(json_agg(json_build_object('sebab', sebab, 'keluarga', keluarga, 'n_item', n_item, 'n_rs', n_rs, 'qty', qty) order by n_item desc, keluarga), '[]'::json) from kl));
$$;

-- 6.3 Kandidat miss (INDIKASI): item belum_diproses yang punya log. Hanya sebab kamus (tak_dikenal) dan katalog (tak_ketemu).
create or replace function private.get_analytics_kandidat_miss(p_dari date default null, p_sampai date default null, p_konteks text default null)
returns json language sql stable security definer set search_path to 'public' as $$
  with f as (
    select * from private.v_fact_permintaan_item f
    where f.kelas = 'belum_diproses' and f.sebab_sumber = 'log'
      and (p_dari is null or f.tanggal >= p_dari) and (p_sampai is null or f.tanggal <= p_sampai)
      and (p_konteks is null or upper(f.konteks) = upper(p_konteks))),
  sb as (select sebab, count(*) as n_item, sum(qty) as qty from f group by 1),
  kl as (select sebab, keluarga, count(*) as n_item, count(distinct rs_key) as n_rs, sum(qty) as qty, min(raw_text) as contoh
         from f where sebab in ('kamus', 'katalog') group by 1, 2 order by 3 desc, 2 limit 200)
  select json_build_object(
    'total_ber_log', (select count(*) from f),
    'per_sebab', (select coalesce(json_agg(json_build_object('sebab', sebab, 'n_item', n_item, 'qty', qty) order by n_item desc), '[]'::json) from sb),
    'baris',     (select coalesce(json_agg(json_build_object('sebab', sebab, 'keluarga', keluarga, 'n_item', n_item, 'n_rs', n_rs, 'qty', qty, 'contoh', contoh) order by n_item desc, keluarga), '[]'::json) from kl));
$$;

-- 6.4 Drill-down item permintaan (dibatasi 500 baris per panggilan; halaman lewat p_offset).
create or replace function private.get_analytics_miss_item(
  p_sebab text default null, p_keluarga text default null, p_kelas text default 'miss',
  p_dari date default null, p_sampai date default null, p_konteks text default null,
  p_limit integer default 200, p_offset integer default 0)
returns json language sql stable security definer set search_path to 'public' as $$
  select coalesce(json_agg(json_build_object(
           'item_id', x.item_id, 'raw_text', x.raw_text, 'nama_rs', x.nama_rs, 'tanggal', x.tanggal, 'pic_sales', x.pic_sales,
           'qty', x.qty, 'qty_known', x.qty_known, 'kelas', x.kelas, 'sebab', x.sebab, 'reason_key', x.reason_key,
           'keluarga', x.keluarga, 'keluarga_sumber', x.keluarga_sumber, 'konteks', x.konteks)
         order by x.tanggal desc, x.item_id desc), '[]'::json)
  from (select * from private.v_fact_permintaan_item f
        where (p_kelas is null or f.kelas = p_kelas) and (p_sebab is null or f.sebab = p_sebab)
          and (p_keluarga is null or f.keluarga = p_keluarga)
          and (p_dari is null or f.tanggal >= p_dari) and (p_sampai is null or f.tanggal <= p_sampai)
          and (p_konteks is null or upper(f.konteks) = upper(p_konteks))
        order by f.tanggal desc, f.item_id desc
        limit greatest(least(coalesce(p_limit, 200), 500), 1) offset greatest(coalesce(p_offset, 0), 0)) x;
$$;

-- 6.5 Diminta vs dipesan per keluarga. JENDELA WAKTU BEDA (permintaan sejak Jul 2026, order sejak Apr 2024):
--     p_periode_sama = true → order dibatasi ke rentang tanggal permintaan. Kuadran dihitung di frontend (logic.js).
--     qty_mentah = semua baris order aktif (tanpa pengecualian) sebagai pembanding; qty_dipesan = terkirim+proses+pindahan (PERKIRAAN, K1/K2).
create or replace function private.get_analytics_diminta_vs_dipesan(
  p_channel text default null, p_dari date default null, p_sampai date default null,
  p_konteks text default null, p_periode_sama boolean default false)
returns json language sql stable security definer set search_path to 'public' as $$
  with pw as (select min(tanggal) as d1, max(tanggal) as d2 from private.v_fact_permintaan_item),
  perm as (
    select keluarga, sum(qty) as qty_diminta, count(*) as n_item, count(distinct permintaan_id) as n_permintaan, count(distinct rs_key) as n_rs
    from private.v_fact_permintaan_item f
    where (p_dari is null or f.tanggal >= p_dari) and (p_sampai is null or f.tanggal <= p_sampai)
      and (p_konteks is null or upper(f.konteks) = upper(p_konteks))
    group by keluarga),
  ord as (
    select o.keluarga, sum(o.qty_dipesan) as qty_dipesan, sum(o.qty) as qty_mentah, count(*) as n_baris, count(distinct o.customers) as n_customer
    from private.v_fact_order o cross join pw
    where (p_channel is null or o.channel = p_channel)
      and case when coalesce(p_periode_sama, false) then o.tanggal between pw.d1 and pw.d2
               else (p_dari is null or o.tanggal >= p_dari) and (p_sampai is null or o.tanggal <= p_sampai) end
      and (p_konteks is null or upper(o.tipe) = upper(p_konteks))
    group by o.keluarga),
  j as (
    select coalesce(p.keluarga, o.keluarga) as keluarga,
           coalesce(p.qty_diminta, 0) as qty_diminta, coalesce(p.n_rs, 0) as n_rs_diminta, coalesce(p.n_permintaan, 0) as n_permintaan,
           coalesce(o.qty_dipesan, 0) as qty_dipesan, coalesce(o.qty_mentah, 0) as qty_mentah,
           coalesce(o.n_baris, 0) as n_baris_order, coalesce(o.n_customer, 0) as n_customer
    from perm p full join ord o on o.keluarga = p.keluarga
    order by coalesce(p.qty_diminta, 0) + coalesce(o.qty_dipesan, 0) desc limit 300)
  select json_build_object(
    'perm_dari', (select d1 from pw), 'perm_sampai', (select d2 from pw),
    'order_dari',   case when coalesce(p_periode_sama, false) then (select d1 from pw) else coalesce(p_dari, (select min(tanggal) from private.v_fact_order)) end,
    'order_sampai', case when coalesce(p_periode_sama, false) then (select d2 from pw) else coalesce(p_sampai, (select max(tanggal) from private.v_fact_order)) end,
    'baris', (select coalesce(json_agg(to_json(j) order by j.qty_diminta + j.qty_dipesan desc, j.keluarga), '[]'::json) from j));
$$;

-- 6.6 Drill-down baris order (asal angka kartu 3).
create or replace function private.get_analytics_order_item(
  p_keluarga text default null, p_channel text default null, p_dari date default null, p_sampai date default null,
  p_limit integer default 200, p_offset integer default 0)
returns json language sql stable security definer set search_path to 'public' as $$
  select coalesce(json_agg(json_build_object(
           'tanggal', x.tanggal, 'channel', x.channel, 'entitas', x.entitas, 'customers', x.customers, 'pnm_code', x.pnm_code,
           'product_description', x.product_description, 'qty', x.qty, 'status', btrim(regexp_replace(x.status, '\s+', ' ', 'g')),
           'status_kelas', x.status_kelas, 'dipesan', x.dipesan) order by x.tanggal desc nulls last), '[]'::json)
  from (select * from private.v_fact_order o
        where (p_keluarga is null or o.keluarga = p_keluarga) and (p_channel is null or o.channel = p_channel)
          and (p_dari is null or o.tanggal >= p_dari) and (p_sampai is null or o.tanggal <= p_sampai)
        order by o.tanggal desc nulls last
        limit greatest(least(coalesce(p_limit, 200), 500), 1) offset greatest(coalesce(p_offset, 0), 0)) x;
$$;

-- 6.7 Kesiapan data (kartu 4): angka jujur tentang kelengkapan data. Tanpa argumen.
create or replace function private.get_analytics_kesiapan_data()
returns json language sql stable security definer set search_path to 'public' as $$
  with f as (select * from private.v_fact_permintaan_item),
  kls as (select kelas, count(*) as n_item, count(*) filter (where sebab_sumber = 'log') as n_ber_log from f group by 1),
  bln as (select bulan, count(*) as n_item from f where kelas = 'belum_diproses' group by 1),
  ks as (select keluarga_sumber, count(*) as n_item from f group by 1),
  oc as (select status_kelas, count(*) as n_baris, sum(qty) as qty from private.v_fact_order group by 1)
  select json_build_object(
    'n_item', (select count(*) from f),
    'n_permintaan', (select count(distinct permintaan_id) from f),
    'n_rs', (select count(distinct rs_key) from f),
    'tanggal_min', (select min(tanggal) from f), 'tanggal_max', (select max(tanggal) from f),
    'per_kelas', (select coalesce(json_agg(json_build_object('kelas', kelas, 'n_item', n_item, 'n_ber_log', n_ber_log)), '[]'::json) from kls),
    'belum_diproses_per_bulan', (select coalesce(json_agg(json_build_object('bulan', bulan, 'n_item', n_item) order by bulan), '[]'::json) from bln),
    'pagu_terisi', (select count(*) from f where pagu_satuan is not null),
    'konteks_kosong', (select count(*) from f where nullif(btrim(konteks), '') is null),
    'qty_tidak_tertulis', (select count(*) from f where not qty_known),
    'log_mulai', (select min(created_at)::date from public.automatch_log),
    'sesi_total', (select count(*) from public.sesi_konversi),
    'sesi_hasil_order_terisi', (select count(*) from public.sesi_konversi where hasil_order is not null),
    'sesi_klik_ekat_terisi', (select count(*) from public.sesi_konversi where klik_ekat_items is not null),
    'keluarga_sumber', (select coalesce(json_agg(json_build_object('sumber', keluarga_sumber, 'n_item', n_item)), '[]'::json) from ks),
    'order_status_kelas', (select coalesce(json_agg(json_build_object('kelas', status_kelas, 'n_baris', n_baris, 'qty', qty) order by n_baris desc), '[]'::json) from oc),
    'order_tanggal_min', (select min(tanggal) from private.v_fact_order),
    'order_tanggal_max', (select max(tanggal) from private.v_fact_order));
$$;

-- 6.8 Dampak harga (kartu 5). p_kode = satu/lebih kode (pisah koma/titik koma/baris baru) ATAU potongan nama (≥3 huruf).
--     Sumber baris: konversi_item (revisi terbaru per sesi) bila ada, kalau tidak sesi_konversi_item. Kunci produk = kode_produk
--     lewat fn_norm_kode (BUKAN produk_id: uuid vs bigint). LEFT JOIN produk: kode yatim tetap tampil, penanda kode_tidak_ada_di_produk.
--     p_harga_baru = what-if (tidak disimpan): dampak = qty × (harga_baru − harga_snapshot).
--     "Terdampak" = pernah dikonversi dengan produk itu (semua sesi berstatus selesai), bukan "sedang dikerjakan".
create or replace function private.get_analytics_dampak_harga(p_kode text, p_harga_baru numeric default null)
returns json language sql stable security definer set search_path to 'public' as $$
  with terms as (
    select btrim(t) as t from unnest(string_to_array(regexp_replace(coalesce(p_kode, ''), '[;\n\r]+', ',', 'g'), ',')) t
    where btrim(t) <> ''),
  latest_rec as (
    select distinct on (sesi_id) id, sesi_id, nama_rs, pic_sales, tanggal
    from public.konversi_record where sesi_id is not null order by sesi_id, revisi desc, id desc),
  r_item as (
    select lr.sesi_id, public.fn_norm_kode(ki.kode_produk) as kn, min(ki.kode_produk) as kode, min(ki.nama_produk) as nama,
           sum(ki.qty)::numeric as qty, max(ki.harga) as harga, 1 as pri, 'snapshot_revisi'::text as harga_sumber
    from latest_rec lr join public.konversi_item ki on ki.konversi_record_id = lr.id
    where ki.kode_produk is not null group by 1, 2),
  s_item as (
    select si.sesi_id, public.fn_norm_kode(si.kode_produk) as kn, min(si.kode_produk) as kode, min(si.nama_produk) as nama,
           sum(si.qty)::numeric as qty, max(si.harga_ekat) as harga, 2 as pri, 'sesi'::text as harga_sumber
    from public.sesi_konversi_item si where si.kode_produk is not null group by 1, 2),
  merged as (
    select distinct on (sesi_id, kn) * from (select * from r_item union all select * from s_item) u order by sesi_id, kn, pri),
  hit as (
    select m.* from merged m
    where exists (select 1 from terms t
                  where public.fn_norm_kode(m.kode) = public.fn_norm_kode(t.t)
                     or (length(t.t) >= 3 and position(lower(t.t) in lower(coalesce(m.nama, ''))) > 0))),
  hrg as (select distinct on (produk_id) produk_id, harga from public.produk_harga where jenis = 'EKATALOG' order by produk_id, tahun desc),
  rows_ as (
    select h.sesi_id, coalesce(lr.nama_rs, s.nama_rs) as nama_rs,
           coalesce(private.analytics_sales(lr.pic_sales), kp.nama_sales) as pic_sales,
           kp.nama as project_nama, coalesce(lr.tanggal, s.updated_at::date) as tanggal,
           (current_date - coalesce(lr.tanggal, s.updated_at::date)) as umur_hari,
           s.hasil_order, h.kode as kode_produk, h.nama as nama_produk, h.qty, h.harga as harga_snapshot, h.harga_sumber,
           g.harga as harga_ekat_sekarang,
           (g.harga - h.harga) as selisih,
           (pr.id is null) as kode_tidak_ada_di_produk,
           case when s.hasil_order = 'klik_ekat'
                  or (s.klik_ekat_items is not null and position(upper(h.kode) in upper(s.klik_ekat_items::text)) > 0)
                  or exists (select 1 from public.konversi_project_klik k
                             where public.fn_norm_kode(k.kode_produk) = h.kn and (k.pinned_sesi_id = s.id or (s.project_id is not null and k.project_id = s.project_id)))
                then 'sudah_klik'
                when s.hasil_order = 'jadi_sph' then 'jadi_sph'
                else 'tanpa_sinyal' end as sinyal,
           case when p_harga_baru is not null and h.harga is not null then h.qty * (p_harga_baru - h.harga) end as dampak
    from hit h
    join public.sesi_konversi s on s.id = h.sesi_id and s.status = 'selesai'
    left join latest_rec lr on lr.sesi_id = h.sesi_id
    left join public.konversi_project kp on kp.id = s.project_id
    left join lateral (select p.id from public.produk p where public.fn_norm_kode(p.kode_produk) = h.kn order by p.id limit 1) pr on true
    left join hrg g on g.produk_id = pr.id)
  select json_build_object(
    'n_baris', (select count(*) from rows_),
    'n_sesi', (select count(distinct sesi_id) from rows_),
    'n_yatim', (select count(*) from rows_ where kode_tidak_ada_di_produk),
    'n_sudah_klik', (select count(*) from rows_ where sinyal = 'sudah_klik'),
    'n_jadi_sph', (select count(*) from rows_ where sinyal = 'jadi_sph'),
    'total_dampak', (select sum(dampak) from rows_),
    'harga_baru', p_harga_baru,
    'produk', (select coalesce(json_agg(json_build_object('kode_produk', kode_produk, 'nama_produk', nama_produk, 'n_sesi', n_sesi,
                 'qty', qty, 'harga_ekat_sekarang', harga_ekat_sekarang, 'kode_tidak_ada_di_produk', yatim) order by n_sesi desc, kode_produk), '[]'::json)
               from (select kode_produk, min(nama_produk) as nama_produk, count(distinct sesi_id) as n_sesi, sum(qty) as qty,
                            max(harga_ekat_sekarang) as harga_ekat_sekarang, bool_or(kode_tidak_ada_di_produk) as yatim
                     from rows_ group by kode_produk limit 50) pp),
    'baris', (select coalesce(json_agg(to_json(x) order by x.tanggal desc nulls last, x.kode_produk), '[]'::json)
              from (select * from rows_ order by tanggal desc nulls last, kode_produk limit 500) x));
$$;

-- ════════════════════════ 7. Pintu publik (guard is_allowed_user, RPC baca) ════════════════════════
create or replace function public.get_analytics_demand(p_dari date default null, p_sampai date default null, p_konteks text default null)
returns json language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.get_analytics_demand(p_dari, p_sampai, p_konteks);
end; $$;

create or replace function public.get_analytics_miss_ringkas(p_dari date default null, p_sampai date default null, p_konteks text default null)
returns json language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.get_analytics_miss_ringkas(p_dari, p_sampai, p_konteks);
end; $$;

create or replace function public.get_analytics_kandidat_miss(p_dari date default null, p_sampai date default null, p_konteks text default null)
returns json language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.get_analytics_kandidat_miss(p_dari, p_sampai, p_konteks);
end; $$;

create or replace function public.get_analytics_miss_item(
  p_sebab text default null, p_keluarga text default null, p_kelas text default 'miss',
  p_dari date default null, p_sampai date default null, p_konteks text default null,
  p_limit integer default 200, p_offset integer default 0)
returns json language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.get_analytics_miss_item(p_sebab, p_keluarga, p_kelas, p_dari, p_sampai, p_konteks, p_limit, p_offset);
end; $$;

create or replace function public.get_analytics_diminta_vs_dipesan(
  p_channel text default null, p_dari date default null, p_sampai date default null,
  p_konteks text default null, p_periode_sama boolean default false)
returns json language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.get_analytics_diminta_vs_dipesan(p_channel, p_dari, p_sampai, p_konteks, p_periode_sama);
end; $$;

create or replace function public.get_analytics_order_item(
  p_keluarga text default null, p_channel text default null, p_dari date default null, p_sampai date default null,
  p_limit integer default 200, p_offset integer default 0)
returns json language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.get_analytics_order_item(p_keluarga, p_channel, p_dari, p_sampai, p_limit, p_offset);
end; $$;

create or replace function public.get_analytics_kesiapan_data()
returns json language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.get_analytics_kesiapan_data();
end; $$;

create or replace function public.get_analytics_dampak_harga(p_kode text, p_harga_baru numeric default null)
returns json language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.get_analytics_dampak_harga(p_kode, p_harga_baru);
end; $$;

-- ════════════════════════ 8. Grants (pola Q9c, §2.7) ════════════════════════
-- public.get_analytics_*  : buang dari public+anon, beri authenticated (postgres/service_role/supabase_admin tetap, default Supabase).
-- private.get_analytics_* : hanya pemilik (postgres). Pembungkus public itu SECURITY DEFINER, jadi authenticated tidak perlu akses.
do $$
declare r record;
begin
  for r in select n.nspname as skema, p.oid::regprocedure as sig
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where p.proname like 'get\_analytics\_%' and n.nspname in ('public', 'private')
  loop
    if r.skema = 'public' then
      execute format('revoke all on function %s from public, anon', r.sig);
      execute format('grant execute on function %s to authenticated', r.sig);
    else
      execute format('revoke all on function %s from public, anon, authenticated, service_role', r.sig);
    end if;
  end loop;
end $$;

revoke all on function private.analytics_sales(text) from public, anon, authenticated, service_role;
revoke all on function public.analytics_norm_teks(text) from public, anon;
grant execute on function public.analytics_norm_teks(text) to authenticated, service_role;
revoke all on private.v_produk_keluarga, private.v_fact_permintaan_item, private.v_fact_order from public, anon, authenticated;

commit;
