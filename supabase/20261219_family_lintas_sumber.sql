-- Simpan keputusan PM untuk pasangan lintas sumber (KLS vs Aesculap). Additif: hanya menambah satu fungsi.
create or replace function public.putuskan_model(p_kunci text, p_nama text, p_ids bigint[], p_status text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_id bigint;
begin
  if not public.is_allowed_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into produk_model (kunci, nama_baku) values (p_kunci, p_nama) on conflict (kunci) do nothing;
  select id into v_id from produk_model where kunci = p_kunci;
  insert into produk_model_anggota (model_id, produk_id, status, sumber, diubah_oleh)
  select v_id, x, p_status, 'atribut', auth.jwt() ->> 'email' from unnest(p_ids) x
  on conflict (model_id, produk_id)
  do update set status = excluded.status, diubah_oleh = excluded.diubah_oleh, diubah_pada = now();
end $$;
revoke all on function public.putuskan_model(text, text, bigint[], text) from public, anon;
grant execute on function public.putuskan_model(text, text, bigint[], text) to authenticated;
notify pgrst, 'reload schema';
