-- Label internal sesi: pembeda antar konversian ber-RS sama (mis. "ICU tambahan").
-- TIDAK PERNAH masuk SPH / Excel / Sheet. Aman dijalankan ulang. Jalankan SEBELUM deploy kodenya.
alter table public.sesi_konversi add column if not exists label text;
alter table public.sesi_konversi drop constraint if exists sesi_konversi_label_len;
alter table public.sesi_konversi add constraint sesi_konversi_label_len check (char_length(label) <= 60);
notify pgrst, 'reload schema';
