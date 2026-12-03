-- 20261130_analytics_ROLLBACK.sql : membuang SEMUA objek modul Analytics. Atomik. Aman dijalankan ulang (if exists).
-- BELUM DIJALANKAN / BELUM TERUJI. Tidak menyentuh tabel data apa pun (modul ini hanya membaca).
begin;

drop function if exists public.get_analytics_demand(date, date, text);
drop function if exists public.get_analytics_miss_ringkas(date, date, text);
drop function if exists public.get_analytics_kandidat_miss(date, date, text);
drop function if exists public.get_analytics_miss_item(text, text, text, date, date, text, integer, integer);
drop function if exists public.get_analytics_diminta_vs_dipesan(text, date, date, text, boolean);
drop function if exists public.get_analytics_order_item(text, text, date, date, integer, integer);
drop function if exists public.get_analytics_kesiapan_data();
drop function if exists public.get_analytics_dampak_harga(text, numeric);

drop function if exists private.get_analytics_demand(date, date, text);
drop function if exists private.get_analytics_miss_ringkas(date, date, text);
drop function if exists private.get_analytics_kandidat_miss(date, date, text);
drop function if exists private.get_analytics_miss_item(text, text, text, date, date, text, integer, integer);
drop function if exists private.get_analytics_diminta_vs_dipesan(text, date, date, text, boolean);
drop function if exists private.get_analytics_order_item(text, text, date, date, integer, integer);
drop function if exists private.get_analytics_kesiapan_data();
drop function if exists private.get_analytics_dampak_harga(text, numeric);

drop view if exists private.v_fact_order;
drop view if exists private.v_fact_permintaan_item;
drop view if exists private.v_produk_keluarga;
drop function if exists private.analytics_sales(text);
drop function if exists public.analytics_norm_teks(text);

commit;
