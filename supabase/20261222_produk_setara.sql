-- Barang setara sebagai atribut produk. Sumber kebenaran tetap keputusan di produk_model_anggota;
-- grup di sini DITURUNKAN (view), jadi Urungkan / ubah keputusan langsung berlaku. Aman dijalankan ulang.
begin;

-- Satu produk KLS boleh setara dengan dua kode Aesculap (dua model), jadi aturan ini harus dilepas.
drop index if exists public.produk_model_satu_setuju;

-- grup_id = id produk terkecil di grup. Bisa berubah kalau anggota berubah: JANGAN disimpan di tabel lain.
-- Beda brand tidak pernah digabung.
create or replace view public.v_produk_setara with (security_invoker = true) as
with recursive e as (
  select distinct a.produk_id a, b.produk_id b
  from produk_model_anggota a
  join produk_model_anggota b using (model_id)
  join produk pa on pa.id = a.produk_id
  join produk pb on pb.id = b.produk_id
  where a.status = 'setuju' and b.status = 'setuju'
    and upper(trim(coalesce(pa.brand,''))) = upper(trim(coalesce(pb.brand,'')))
), r(a, b) as (
  select a, b from e
  union
  select r.a, e.b from r join e on e.a = r.b
)
select a as produk_id, min(b) as grup_id from r group by a having count(*) > 1;
grant select on public.v_produk_setara to authenticated;

-- Pintu baca untuk fitur lain: semua padanan dari satu kode produk.
create or replace function public.cari_setara(p_kode_produk text)
returns setof public.produk language sql stable security invoker set search_path to 'public' as $$
  select p.* from produk asal
  join v_produk_setara s on s.produk_id = asal.id
  join v_produk_setara t on t.grup_id = s.grup_id and t.produk_id <> asal.id
  join produk p on p.id = t.produk_id
  where asal.kode_produk = p_kode_produk
$$;
revoke all on function public.cari_setara(text) from public, anon;
grant execute on function public.cari_setara(text) to authenticated;

-- Simpan keputusan satu family sekaligus (semua berhasil atau semua batal).
-- p_baris: [{"kunci":"map:..","ids":[1,2],"status":"setuju"}]
create or replace function public.putuskan_family(p_baris jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_harap int; v_kena int;
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(sum(jsonb_array_length(x->'ids')),0) into v_harap from jsonb_array_elements(p_baris) x;
  update produk_model_anggota a
     set status = x->>'status', diubah_oleh = auth.jwt() ->> 'email', diubah_pada = now()
    from jsonb_array_elements(p_baris) x, produk_model m
   where m.kunci = x->>'kunci' and a.model_id = m.id
     and a.produk_id in (select v::bigint from jsonb_array_elements_text(x->'ids') v);
  get diagnostics v_kena = row_count;
  if v_kena <> v_harap then raise exception 'Data family berubah, muat ulang halaman'; end if;
end $$;
revoke all on function public.putuskan_family(jsonb) from public, anon;
grant execute on function public.putuskan_family(jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
