-- Ganti semua USULAN dengan hasil pencocok. Keputusan 'setuju' / 'tolak' tidak disentuh.
begin;
create or replace function public.usulkan_kode(p_baris jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  if coalesce(jsonb_array_length(p_baris),0) = 0 then raise exception 'Usulan kosong, dibatalkan'; end if;
  delete from kode_setara where status = 'usulan';
  insert into kode_setara (kode_kls, kode_aesculap, peringkat, catatan)
  select x->>'kode_kls', x->>'kode_aesculap', x->>'peringkat', x->>'catatan' from jsonb_array_elements(p_baris) x
  on conflict do nothing;
end $$;
revoke all on function public.usulkan_kode(jsonb) from public, anon;
grant execute on function public.usulkan_kode(jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
