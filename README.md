# Milad 2 Abad – Sistem Kehadiran Wali Santri

Aplikasi manajemen registrasi dan kehadiran wali santri untuk rangkaian acara **Milad 2 Abad**, dibangun menggunakan **React + Vite + Tailwind CSS** dan **Supabase** (Auth, PostgreSQL, Row Level Security, RPC Atomik, Edge Functions, Realtime, dan Storage).

## Prinsip Arsitektur Utama

1. **1 Keluarga = 1 QR Code Permanen (256-bit)**: QR terhubung ke entitas keluarga tanpa PII (tidak memuat nama, NIS, atau nomor HP).
2. **Pencatatan Kehadiran Per Individu Wali**: Saat QR keluarga dipindai, operator memilih secara eksplisit wali yang hadir (`Ayah`, `Ibu`, `Wali`). Wali yang tidak dipilih tetap berstatus **Belum Hadir**.
3. **Transaksi Atomik & Anti-Duplikasi**: Check-in dieksekusi di server melalui RPC `perform_guardian_checkin` dengan `UNIQUE (event_id, guardian_id)` sehingga pemindaian bersamaan di dua pos tidak mungkin mencatat kehadiran ganda.
4. **Multi-Acara Independen**: Kehadiran satu acara terpisah dari acara lain; seluruh wali aktif otomatis terdaftar pada acara baru dan dapat dikecualikan per individu.

## Menjalankan Secara Lokal

### 1. Jalankan Supabase Lokal (Docker)
```bash
supabase start
```
Salin `API URL` dan `anon key` dari output ke `.env`:
```env
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<anon-key>
```

### 2. Jalankan Edge Functions (Jika diperlukan terpisah)
```bash
supabase functions serve --no-verify-jwt
```

### 3. Jalankan Frontend
```bash
npm install
npm run dev
```

### Akun Uji Lokal (Hasil Seed)
Semua akun menggunakan kata sandi `Milad2Abad#2026`:
- **Super Admin**: `superadmin@milad2abad.id`
- **Admin Acara**: `adminacara@milad2abad.id`
- **Operator Pos**: `operator@milad2abad.id`

## Pengujian
```bash
npm test
npm run build
```
