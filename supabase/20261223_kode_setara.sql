-- Kesetaraan ditentukan per KODE ASLI (bukan per produk/AKD). Aman dijalankan ulang.
begin;
create table if not exists public.kode_setara (
  kode_kls text not null,
  kode_aesculap text not null,
  status text not null default 'usulan' check (status in ('usulan','setuju','tolak')),
  peringkat text not null default 'A',
  catatan text,
  diubah_oleh text,
  diubah_pada timestamptz not null default now(),
  primary key (kode_kls, kode_aesculap)
);
alter table public.kode_setara enable row level security;
drop policy if exists baca_kode_setara on public.kode_setara;
create policy baca_kode_setara on public.kode_setara for select to authenticated using (public.is_allowed_user());
grant select on public.kode_setara to authenticated;

-- Pindahkan data lama. Keputusan yang bentrok antar produk kembali jadi 'usulan' (diputuskan ulang).
insert into public.kode_setara (kode_kls, kode_aesculap, status, peringkat, catatan, diubah_oleh, diubah_pada)
select upper(trim(p.kode_asli)), upper(trim(substr(m.kunci, 5))),
  case when bool_and(a.status='setuju') then 'setuju' when bool_and(a.status='tolak') then 'tolak' else 'usulan' end,
  coalesce(max(m.peringkat), 'A'), max(m.catatan), max(a.diubah_oleh), max(a.diubah_pada)
from produk_model m join produk_model_anggota a on a.model_id = m.id join produk p on p.id = a.produk_id
where m.kunci like 'map:%' and nullif(trim(p.kode_asli),'') is not null
  and upper(trim(p.kode_asli)) <> upper(trim(substr(m.kunci, 5)))
group by 1, 2
on conflict do nothing;

-- Kolom view sama dengan sebelumnya, jadi cari_setara() tetap jalan.
create or replace view public.v_produk_setara with (security_invoker = true) as
with recursive e as (
  select kode_kls a, kode_aesculap b from kode_setara where status='setuju'
  union select kode_aesculap, kode_kls from kode_setara where status='setuju'
), r(a, b) as (
  select a, a from e
  union
  select r.a, e.b from r join e on e.a = r.b
), g as (select a kode, min(b) akar from r group by a)
select p.id as produk_id, min(p.id) over (partition by g.akar) as grup_id
from g join produk p on upper(trim(p.kode_asli)) = g.kode;

-- p_baris: [{"kunci":"<kode kls>","ids":["<kode aesculap>"],"status":"setuju"}]
create or replace function public.putuskan_kode(p_baris jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_harap int; v_kena int;
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(sum(jsonb_array_length(x->'ids')),0) into v_harap from jsonb_array_elements(p_baris) x;
  update kode_setara k
     set status = x->>'status', diubah_oleh = auth.jwt() ->> 'email', diubah_pada = now()
    from jsonb_array_elements(p_baris) x
   where k.kode_kls = x->>'kunci' and (x->'ids') ? k.kode_aesculap;
  get diagnostics v_kena = row_count;
  if v_kena <> v_harap then raise exception 'Data family berubah, muat ulang halaman'; end if;
end $$;
revoke all on function public.putuskan_kode(jsonb) from public, anon;
grant execute on function public.putuskan_kode(jsonb) to authenticated;
-- Data untuk halaman Family. Pencocokan kode dirapikan di sini, data produk/master tidak diubah.
create or replace function public.produk_family()
returns setof public.produk language sql stable security invoker set search_path to 'public' as $$
  select * from produk p where upper(trim(p.kode_asli)) in
    (select kode_kls from kode_setara union select kode_aesculap from kode_setara)
$$;
create or replace function public.master_family()
returns setof public.master_produk language sql stable security invoker set search_path to 'public' as $$
  select * from master_produk m where upper(trim(m.kode_asli)) in
    (select kode_kls from kode_setara union select kode_aesculap from kode_setara)
$$;
revoke all on function public.produk_family(), public.master_family() from public, anon;
grant execute on function public.produk_family(), public.master_family() to authenticated;
notify pgrst, 'reload schema';
commit;
