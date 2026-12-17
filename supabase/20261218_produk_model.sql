-- Product family: family -> model (produk yang setara) -> produk. Aman dijalankan ulang.
create table if not exists public.produk_model (
  id bigint generated always as identity primary key,
  kunci text not null unique,          -- 'ka:<kode_asli>' atau 'atr:<kunci atribut>'
  family text,
  nama_baku text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.produk_model_anggota (
  model_id bigint not null references public.produk_model(id) on delete cascade,
  produk_id bigint not null references public.produk(id) on delete cascade,
  status text not null default 'usulan' check (status in ('usulan','setuju','tolak')),
  sumber text not null check (sumber in ('kode_asli','atribut','manual')),
  diubah_oleh text,
  diubah_pada timestamptz not null default now(),
  primary key (model_id, produk_id)
);
-- satu produk hanya boleh disetujui di satu model
create unique index if not exists produk_model_satu_setuju
  on public.produk_model_anggota (produk_id) where status = 'setuju';

alter table public.produk_model enable row level security;
alter table public.produk_model_anggota enable row level security;
drop policy if exists baca_model on public.produk_model;
create policy baca_model on public.produk_model for select to authenticated using (public.is_allowed_user());
drop policy if exists baca_anggota on public.produk_model_anggota;
create policy baca_anggota on public.produk_model_anggota for select to authenticated using (public.is_allowed_user());

create or replace function public.set_status_model_anggota(p_model bigint, p_ids bigint[], p_status text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  update produk_model_anggota
     set status = p_status, diubah_oleh = auth.jwt() ->> 'email', diubah_pada = now()
   where model_id = p_model and produk_id = any(p_ids);
end $$;
revoke all on function public.set_status_model_anggota(bigint, bigint[], text) from public, anon;
grant execute on function public.set_status_model_anggota(bigint, bigint[], text) to authenticated;

-- Isi awal: kode_asli yang dipakai lintas brand. Semuanya masih 'usulan'.
with p as (
  select id, brand, nama_produk, upper(trim(kode_asli)) k
  from public.produk
  where tipe = 'INSTRUMENT' and is_active and nullif(trim(kode_asli), '') is not null
), g as (
  select k, (array_agg(nama_produk order by length(nama_produk) desc))[1] nama
  from p group by k having count(distinct brand) > 1
)
insert into public.produk_model (kunci, nama_baku)
select 'ka:' || k, nama from g
on conflict (kunci) do nothing;

insert into public.produk_model_anggota (model_id, produk_id, sumber)
select m.id, p.id, 'kode_asli'
from public.produk p
join public.produk_model m on m.kunci = 'ka:' || upper(trim(p.kode_asli))
where p.tipe = 'INSTRUMENT' and p.is_active
on conflict do nothing;

notify pgrst, 'reload schema';
