-- Simpan pilihan "Gabung sesi" per sesi supaya terlihat oleh semua anggota tim.
-- Tanpa kolom ini pilihan hanya tersimpan di browser masing-masing.
alter table public.sesi_konversi add column if not exists gabung_sesi jsonb;
notify pgrst, 'reload schema';
