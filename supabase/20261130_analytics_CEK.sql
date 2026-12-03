-- 20261130_analytics_CEK.sql : SATU statement, SATU dump (kode text, hasil jsonb). Jalankan sekali SETELAH 20261130_analytics.sql,
-- salin seluruh grid ke sesi pembangun. Tiap cabang punya `kode` unik; bila satu cabang error (kolom beda dari dugaan),
-- kirim pesan errornya saja. BELUM DIJALANKAN / BELUM TERUJI (penulis tanpa akses DB).
-- Angka acuan = profil 30 Nov 2026 (plan v2). Bila data sudah bertambah sejak itu, selisih kecil WAJAR: lihat kolom `ok` hanya sebagai petunjuk.
-- Memanggil fungsi private.* langsung (SQL editor berjalan sebagai postgres tanpa JWT, jadi pembungkus public akan menolak 'forbidden').

with f as (select * from private.v_fact_permintaan_item),
fam as (select keluarga, count(*) as n_item, count(distinct rs_key) as n_rs, sum(qty) as qty from f group by 1),
okls as (select status_kelas as kelas, count(*) as n_baris, sum(qty) as qty from private.v_fact_order group by 1),
priv as (   -- grants fungsi baru: public = 4 grantee, private = hanya postgres (Q9c)
  select routine_schema, routine_name, specific_name,
         array_agg(distinct grantee order by grantee) as grantee
  from information_schema.routine_privileges
  where routine_name like 'get\_analytics\_%' group by 1, 2, 3),
yatim as (
  select 'konversi_item' as sumber, ki.kode_produk, min(ki.nama_produk) as nama_produk, count(*) as n
  from public.konversi_item ki
  where ki.kode_produk is not null and not exists (select 1 from public.produk p where public.fn_norm_kode(p.kode_produk) = public.fn_norm_kode(ki.kode_produk))
  group by 1, 2
  union all
  select 'sesi_konversi_item', si.kode_produk, min(si.nama_produk), count(*)
  from public.sesi_konversi_item si
  where si.kode_produk is not null and not exists (select 1 from public.produk p where public.fn_norm_kode(p.kode_produk) = public.fn_norm_kode(si.kode_produk))
  group by 1, 2),
kolom as (   -- asumsi kolom (A1, A6, A8): yang hilang tampil sebagai ada = false
  select e.t, e.c, exists (select 1 from information_schema.columns ic where ic.table_name = e.t and ic.column_name = e.c) as ada
  from (values ('permintaan_rs','nama_rs'),('permintaan_rs','pic_sales'),('permintaan_rs','sesi_id'),('permintaan_rs','tanggal'),
               ('sesi_konversi','nama_rs'),('sesi_konversi','project_id'),('sesi_konversi','status'),('sesi_konversi','hasil_order'),
               ('sesi_konversi','klik_ekat_items'),('sesi_konversi','updated_at'),
               ('orderan_lintas_entitas','channel'),('orderan_lintas_entitas','customer_po_date'),('orderan_lintas_entitas','pnm_code'),
               ('orderan_lintas_entitas','product_description'),('orderan_lintas_entitas','qty'),('orderan_lintas_entitas','entitas'),
               ('orderan_lintas_entitas','customers'),('orderan_lintas_entitas','status'),('orderan_lintas_entitas','hilang_dari_sheet_at'),
               ('konversi_project_klik','pinned_sesi_id'),('sales_alias','alias'),('sales_alias','sales_id'),('sales','nama'),
               ('permintaan_item_produk','item_id'),('produk','kategori')) as e(t, c))

select 'CEK01_kelas_vs_acuan' as kode, coalesce(jsonb_agg(to_jsonb(t) order by t.kelas), '[]'::jsonb) as hasil
from (select kelas, count(*) as n,
        case kelas when 'terpenuhi' then 1788 when 'miss' then 633 when 'belum_diproses' then 1813 else 0 end as acuan,
        count(*) = case kelas when 'terpenuhi' then 1788 when 'miss' then 633 when 'belum_diproses' then 1813 else 0 end as ok
      from f group by kelas
      union all select 'TOTAL_non_junk', count(*), 4234, count(*) = 4234 from f) t

union all   -- CEK02: sebab × kelas (bandingkan dengan §2.2: tanpa_log di miss ≈ 470 + 19 bertanda log)
select 'CEK02_sebab_x_kelas', coalesce(jsonb_agg(to_jsonb(t) order by t.kelas, t.n desc), '[]'::jsonb)
from (select kelas, sebab, count(*) as n from f group by 1, 2) t

union all   -- CEK03: reason_key yang jatuh ke 'lainnya' (harus kosong; bila ada, tambahkan ke pemetaan, jangan dibiarkan)
select 'CEK03_reason_key_lainnya', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
from (select reason_key, count(*) as n from f where sebab = 'lainnya' group by 1 order by 2 desc) t

union all   -- CEK04: cakupan 4 level keluarga, total dan per kelas
select 'CEK04_keluarga_sumber', coalesce(jsonb_agg(to_jsonb(t) order by t.keluarga_sumber, t.kelas), '[]'::jsonb)
from (select keluarga_sumber, kelas, count(*) as n from f group by 1, 2) t

union all   -- CEK05: 50 keluarga teratas (nilai fragmentasi)
select 'CEK05_top50_keluarga', coalesce(jsonb_agg(to_jsonb(t) order by t.n_rs desc, t.n_item desc), '[]'::jsonb)
from (select * from fam order by n_rs desc, n_item desc, keluarga limit 50) t

union all   -- CEK06: jumlah keluarga total dan yang berukuran 1 (item tunggal) + 30 contohnya
select 'CEK06_keluarga_ukuran_1', jsonb_build_object(
  'n_keluarga', (select count(*) from fam),
  'n_ukuran_1', (select count(*) from fam where n_item = 1),
  'contoh', (select coalesce(jsonb_agg(keluarga), '[]'::jsonb) from (select keluarga from fam where n_item = 1 order by keluarga limit 30) c))

union all   -- CEK07: pasangan `inti` produk_varian yang kunci normalnya sama (fragmentasi; mis. INSTR BOX LID W BUTTON vs INSTRUMENT BOX LID W/ BUTTON)
select 'CEK07_inti_bertabrakan', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
from (select public.analytics_norm_teks(inti) as kunci, array_agg(distinct inti) as inti_asli, count(distinct inti) as n_ejaan
      from public.produk_varian where inti is not null
      group by 1 having count(distinct inti) > 1 order by 3 desc, 1 limit 40) t

union all   -- CEK08: status_kelas order vs acuan DUMP-1 (+17 RMP-... REV.n → pindahan; lainnya diharapkan 1 baris)
select 'CEK08_status_kelas_order', coalesce(jsonb_agg(to_jsonb(t) order by t.n_baris desc), '[]'::jsonb)
from (select kelas, n_baris, qty,
        case kelas when 'terkirim' then 8759 when 'proses' then 997 when 'pindahan' then 905 when 'batal' then 195
                   when 'revisi_lama' then 142 when 'lainnya' then 1 end as acuan_baris
      from okls
      union all select 'TOTAL', sum(n_baris), sum(qty), 10999 from okls) t

union all   -- CEK09: sisa kelas 'lainnya' di order (pantau; harus ≈ 1: JADI ORDER FREE)
select 'CEK09_order_lainnya', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
from (select btrim(regexp_replace(status, '\s+', ' ', 'g')) as status, count(*) as n
      from private.v_fact_order where status_kelas = 'lainnya' group by 1 order by 2 desc limit 30) t

union all   -- CEK10: KONFIRMASI JAMAL, dua inferensi yang mengubah angka "dipesan"
select 'CEK10_KONFIRMASI_JAMAL_inferensi', jsonb_build_object(
  'K1_DONE_PRODUKSI_dihitung_proses', (select jsonb_build_object('baris', count(*), 'qty', sum(qty)) from private.v_fact_order where status ~* '^\s*DONE PRODUKSI'),
  'K2_RMP_REVn_dihitung_pindahan', (select jsonb_build_object('baris', count(*), 'qty', sum(qty)) from private.v_fact_order where status ~* '^\s*RMP-' and status_kelas = 'pindahan'),
  'contoh_K2', (select coalesce(jsonb_agg(s), '[]'::jsonb) from (select distinct btrim(regexp_replace(status, '\s+', ' ', 'g')) as s from private.v_fact_order where status ~* '^\s*RMP-' limit 8) x),
  'catatan', 'Pertanyaan untuk Jamal: (1) DONE PRODUKSI = produksi selesai, belum terkirim? (2) RMP-... REV.n tanpa awalan DARI = baris pengganti revisi (qty hidup)? Juga: ANULIR/CANCEL = batal, REV ==> = revisi lama, DARI RMP = pindahan hidup?')

union all   -- CEK11: kode konversi yatim (harus 24 baris total sampai ada perubahan data; Q9d)
select 'CEK11_kode_yatim', jsonb_build_object(
  'total_baris', (select coalesce(sum(n), 0) from yatim), 'acuan', 24,
  'rincian', (select coalesce(jsonb_agg(to_jsonb(y) order by y.n desc), '[]'::jsonb) from yatim y))

union all   -- CEK12: grants fungsi baru vs pola Q9c
select 'CEK12_grants', coalesce(jsonb_agg(jsonb_build_object('skema', routine_schema, 'fungsi', routine_name, 'grantee', grantee,
  'ok', case when routine_schema = 'public' then grantee = array['authenticated','postgres','service_role','supabase_admin']
             else grantee = array['postgres'] end) order by routine_schema, routine_name), '[]'::jsonb)
from priv

union all   -- CEK13: asumsi kolom (A1, A6, A8, ...): hanya yang HILANG
select 'CEK13_kolom_hilang', coalesce(jsonb_agg(jsonb_build_object('tabel', t, 'kolom', c)), '[]'::jsonb) from kolom where not ada

union all   -- CEK14: nilai konteks yang sebenarnya (asumsi A3: SET / INSTRUMENT / UNIT)
select 'CEK14_konteks_nilai', coalesce(jsonb_agg(to_jsonb(t) order by t.n desc), '[]'::jsonb)
from (select konteks, count(*) as n from f group by 1) t

union all   -- CEK15: cakupan log per kelas (acuan §2.2: belum_diproses 1485/1813, terpenuhi 173/1788, miss 19/633) + tanggal mulai log (19 Nov 2026)
select 'CEK15_cakupan_log', jsonb_build_object(
  'per_kelas', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from (select kelas, count(*) as n, count(*) filter (where sebab_sumber = 'log') as n_ber_log from f group by 1) t),
  'log_mulai', (select min(created_at)::date from public.automatch_log),
  'pagu_terisi_acuan_129', (select count(*) from f where pagu_satuan is not null))

union all   -- CEK16: uji asap fungsi private (bentuk hasil, bukan angka). Dampak harga dicoba dengan kode yatim U182 (acuan: n_yatim > 0)
select 'CEK16_smoke_rpc', jsonb_build_object(
  'demand_n_keluarga', jsonb_array_length(private.get_analytics_demand()::jsonb),
  'miss_ringkas_keys', (select jsonb_agg(k) from jsonb_object_keys(private.get_analytics_miss_ringkas()::jsonb) k),
  'kandidat_total_ber_log', private.get_analytics_kandidat_miss()::jsonb -> 'total_ber_log',
  'miss_item_n', jsonb_array_length(private.get_analytics_miss_item(null, null, 'miss', null, null, null, 5, 0)::jsonb),
  'dvd_keys', (select jsonb_agg(k) from jsonb_object_keys(private.get_analytics_diminta_vs_dipesan()::jsonb) k),
  'order_item_n', jsonb_array_length(private.get_analytics_order_item(null, null, null, null, 5, 0)::jsonb),
  'kesiapan_keys', (select jsonb_agg(k) from jsonb_object_keys(private.get_analytics_kesiapan_data()::jsonb) k),
  'dampak_U182', (select jsonb_build_object('n_baris', r -> 'n_baris', 'n_yatim', r -> 'n_yatim', 'n_sesi', r -> 'n_sesi')
                  from (select private.get_analytics_dampak_harga('RB999-KE921-B99-U182')::jsonb as r) q))

order by 1;
