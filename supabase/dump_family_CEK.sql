-- Hanya membaca. Jalankan di Supabase SQL Editor, salin hasil JSON-nya.
with p as (select upper(trim(kode_asli)) k, * from produk where nullif(trim(kode_asli),'') is not null),
f as (select distinct p.k from produk_model_anggota a join p on p.id=a.produk_id)
select jsonb_pretty(jsonb_build_object(
 'kolom', (select jsonb_object_agg(table_name, c) from (select table_name, jsonb_agg(column_name||' '||data_type order by ordinal_position) c
    from information_schema.columns where table_schema='public' and table_name in ('produk','master_produk','produk_model','produk_model_anggota') group by 1) x),
 'kode_family', (select count(*) from f),
 'tidak_ada_di_master', (select count(*) from f where not exists (select 1 from master_produk m where upper(trim(m.kode_asli))=f.k)),
 'kode_belum_rapi', (select count(*) from produk where kode_asli <> upper(trim(kode_asli))),
 'kode_dengan_banyak_produk', (select count(*) from (select k from p group by k having count(*)>1) x),
 'contoh_BM503R', (select jsonb_agg(to_jsonb(p)) from p where k='BM503R'),
 'master_BM503R', (select jsonb_agg(to_jsonb(m)) from master_produk m where upper(trim(kode_asli)) in ('BM503R','20-500-15-07'))
)) as dump;
