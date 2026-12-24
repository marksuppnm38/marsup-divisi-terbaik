// config.js
// SATU-SATUNYA tempat alamat & anon key Supabase. Dimuat index.html paling awal
// (classic script), dibaca semua modul lewat window.PNM_CONFIG.
//
// Ganti backend: edit dua nilai di bawah -> `npm run config` -> commit.
// (`npm run config` menyamakan CSP di vercel.json + serve.json dan preconnect di index.html.)
//
// Isi file ini PUBLIK (dikirim ke browser). Hanya anon/publishable key, JANGAN service_role.
window.PNM_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://ptkkbsemihcyndisjoor.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB0a2tic2VtaWhjeW5kaXNqb29yIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI0Njc4MzgsImV4cCI6MjA5ODA0MzgzOH0.QsCqmcqQcXvz1f8bLkagvMbAGUBbBP-3Wa5Aore5OMo',
});
