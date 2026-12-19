# Panduan Deployment Produksi – Milad 2 Abad

## 1. Persiapan Supabase Cloud
1. Buat project baru di Supabase Cloud.
2. Di **Authentication -> Providers -> Email**, nonaktifkan **Allow new users to sign up** agar tidak ada registrasi publik.
3. Hubungkan CLI dan dorong migrasi database:
   ```bash
   supabase link --project-ref <PROJECT_REF>
   supabase db push
   ```
4. Atur secret CORS produksi (isi daftar domain resmi aplikasi, dipisahkan koma):
   ```bash
   supabase secrets set ALLOWED_ORIGINS=https://kehadiran.pesantrenanda.id
   ```
5. Deploy seluruh 7 Edge Functions:
   ```bash
   supabase functions deploy verify-family-qr
   supabase functions deploy checkin
   supabase functions deploy generate-family-qr
   supabase functions deploy revoke-family-qr
   supabase functions deploy import-guardians
   supabase functions deploy export-attendance
   supabase functions deploy manage-users
   ```
6. Buat akun Super Admin pertama melalui Supabase Dashboard (**Authentication -> Users -> Add User**), lalu masukkan baris `profiles` dengan `role_id` dari `roles.code = 'super_admin'`.

## 2. Hosting Frontend (HTTPS Wajib untuk Kamera HP)
- Browser modern mewajibkan **HTTPS** agar kamera HP (`html5-qrcode`) dapat diakses di halaman `/scanner`.
- Set environment variables saat build (`dist/`):
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `VITE_PESANTREN_NAME`
  - `VITE_PESANTREN_SUBTITLE`
  - `VITE_TIMEZONE=Asia/Jakarta`
- Deploy folder `dist/` ke Vercel, Netlify, atau Cloudflare Pages (semua menyediakan HTTPS otomatis) dengan fallback SPA (`/* -> /index.html`).

## 3. Backup Database Berkala
- Aktifkan **Daily Backups / PITR** di Supabase Cloud, atau jadwalkan `pg_dump` harian di server terpisah.
- Selain itu, Super Admin dapat mengunduh snapshot JSON lengkap kapan saja melalui menu **Pengaturan -> Unduh Backup Lengkap**.
