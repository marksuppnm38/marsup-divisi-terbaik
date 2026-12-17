-- Hapus SATU item dari Permintaan RS (ikon sampah di baris modal "Permintaan RS Sesi Ini").
--
-- Disusun dari dump skema produksi (CEK_skema_permintaan_rs.sql, 2026-12-17):
--   * permintaan_item_produk.item_id -> permintaan_item ON DELETE CASCADE: link produk ke item ikut terhapus.
--     Produk di Clipboard (sesi_konversi_item) TIDAK disentuh, dan tidak ada trigger di tabel permintaan_*.
--   * RLS permintaan_* hanya punya policy SELECT; tulis lewat RPC SECURITY DEFINER seperti ini.
--   * Izin: pola sama dengan delete_permintaan_section (can_delete() + allowed_users).
--   * Hanya sesi 'berjalan': Permintaan RS sesi yang sudah selesai ikut dibaca analytics (v_fact_permintaan_item).
--   * Counter permintaan_rs (items_total / items_terpenuhi / tingkat_pemenuhan) dihitung ulang, rumus sama dengan
--     sinkron_kebutuhan_rs_sesi dan finalize_permintaan_rs.
--
-- Juga membuang hapus_permintaan_rs (hapus-seluruh-Permintaan-RS) dari iterasi sebelumnya, kalau sempat dijalankan.

drop function if exists public.hapus_permintaan_rs(bigint);

create or replace function public.hapus_permintaan_item(p_item_id bigint)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_pid     bigint;
  v_sesi_id uuid;
  v_status  text;
  v_total   integer;
  v_ok      integer;
begin
  if not public.can_delete() then
    raise exception 'Tidak diizinkan menghapus' using errcode = '42501';
  end if;
  if not exists (select 1 from allowed_users where lower(email) = lower(auth.jwt() ->> 'email')) then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;

  select i.permintaan_id, r.sesi_id into v_pid, v_sesi_id
  from permintaan_item i
  join permintaan_rs r on r.id = i.permintaan_id
  where i.id = p_item_id
  for update of i;
  if not found then
    return; -- sudah terhapus (mis. oleh rekan duluan): anggap berhasil
  end if;

  if v_sesi_id is not null then
    select status into v_status from sesi_konversi where id = v_sesi_id;
    if v_status is distinct from 'berjalan' then
      raise exception 'Sesi sudah selesai, item tidak bisa dihapus' using errcode = 'P0001';
    end if;
  end if;

  delete from permintaan_item where id = p_item_id;   -- link produk ikut lewat ON DELETE CASCADE

  select count(*), count(*) filter (where status = 'TERPENUHI') into v_total, v_ok
  from permintaan_item where permintaan_id = v_pid;

  update permintaan_rs
  set items_total       = v_total,
      items_terpenuhi   = v_ok,
      tingkat_pemenuhan = case when v_total > 0 then round(v_ok::numeric / v_total::numeric * 100, 1) else 0 end
  where id = v_pid;
end;
$$;

revoke all on function public.hapus_permintaan_item(bigint) from public, anon;
grant execute on function public.hapus_permintaan_item(bigint) to authenticated;

notify pgrst, 'reload schema';
