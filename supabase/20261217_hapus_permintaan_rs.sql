-- Hapus seluruh Permintaan RS sebuah sesi (tombol "Hapus" di modal "Permintaan RS Sesi Ini").
--
-- Disusun dari dump skema produksi (CEK_skema_permintaan_rs.sql, 2026-12-17):
--   * permintaan_item, permintaan_item_produk, permintaan_section sudah ON DELETE CASCADE ke permintaan_rs,
--     jadi cukup DELETE permintaan_rs.
--   * konversi_record.permintaan_id -> permintaan_rs(id) TANPA cascade (NO ACTION): wajib dilepas dulu, kalau tidak
--     DELETE gagal begitu sesi pernah membuat Record. Baris Record-nya sendiri tidak disentuh.
--   * Yang dihapus HANYA Permintaan RS dengan id yang diberikan (atomic, satu transaksi). get_permintaan_by_sesi menampilkan
--     permintaan_rs TERBARU per sesi; kalau data lama punya >1 baris per sesi (bug lama "Permintaan RS kedua"), yang
--     lebih lama akan tampil setelah ini, dan sesi_konversi.pagu diselaraskan ke yang tampil itu. Frontend memuat ulang.
--   * Tidak ada trigger di tabel permintaan_*; Clipboard (sesi_konversi_item) tidak disentuh.
--   * Izin: pola sama dengan delete_permintaan_section (can_delete() + allowed_users). RLS permintaan_* hanya punya
--     policy SELECT; tulis lewat RPC SECURITY DEFINER seperti ini.
--   * Hanya sesi 'berjalan': Permintaan RS sesi yang sudah selesai ikut dibaca analytics (v_fact_permintaan_item).
--   * sesi_konversi.pagu diselaraskan dengan Permintaan RS yang tersisa (null bila tidak ada), seperti update_permintaan_pagu.

create or replace function public.hapus_permintaan_rs(p_permintaan_id bigint)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_sesi_id uuid;
  v_status  text;
  v_pagu    numeric;
begin
  if not public.can_delete() then
    raise exception 'Tidak diizinkan menghapus' using errcode = '42501';
  end if;
  if not exists (select 1 from allowed_users where lower(email) = lower(auth.jwt() ->> 'email')) then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;

  select sesi_id into v_sesi_id from permintaan_rs where id = p_permintaan_id for update;
  if not found then
    return; -- sudah terhapus (mis. oleh rekan duluan): anggap berhasil
  end if;

  if v_sesi_id is not null then
    select status into v_status from sesi_konversi where id = v_sesi_id for update;
    if v_status is distinct from 'berjalan' then
      raise exception 'Sesi sudah selesai, Permintaan RS tidak bisa dihapus' using errcode = 'P0001';
    end if;
  end if;

  update konversi_record set permintaan_id = null where permintaan_id = p_permintaan_id;
  delete from permintaan_rs where id = p_permintaan_id;   -- item, link produk, dan section ikut lewat ON DELETE CASCADE

  if v_sesi_id is not null then
    select pagu into v_pagu from permintaan_rs where sesi_id = v_sesi_id order by created_at desc limit 1;
    update sesi_konversi set pagu = v_pagu, updated_at = now() where id = v_sesi_id;
  end if;
end;
$$;

revoke all on function public.hapus_permintaan_rs(bigint) from public, anon;
grant execute on function public.hapus_permintaan_rs(bigint) to authenticated;

notify pgrst, 'reload schema';
