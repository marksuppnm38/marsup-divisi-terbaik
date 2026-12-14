-- Opsional: jejak sesi lain yang ikut digabung ke satu SPH. Tanpa kolom ini aplikasi tetap jalan.
alter table public.sph_records add column if not exists sesi_gabungan jsonb;
notify pgrst, 'reload schema';
