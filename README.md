# Web Denah Kursi · Onboarding Member GDGoC TUP

Aplikasi web publik & konsol admin untuk pencarian kursi peserta dan penyusunan denah otomatis berbasis tim di **Aula Rachmat Effendi** (4 section × 8 baris × 6 kursi = 192 kursi).

## Fitur Utama

### Halaman Publik (`/` dan `/tim/[no]`)
- **Pencarian cepat (< 30 detik di HP):** Cari berdasarkan nama atau nama tim (minimal 3 huruf, tidak peka huruf besar/kecil), atau cari berdasarkan **NIM via server** (`/api/public/lookup-nim`) tanpa NIM pernah dikirim ke browser.
- **Kartu tiket kursi:** Kode kursi besar (`B-3-5`), petunjuk lokasi (*"Section B, baris 3 dari depan, kursi 5 dari kiri"*), nama tim, daftar teman setim + kursinya, dan penyimpanan kursi terakhir di browser untuk sinyal aula yang lemah.
- **Denah interaktif:** Panggung di atas, 4 section (konfigurabel berjejer atau 2×2), sorotan kursi sendiri & teman setim tanpa menampilkan nama di tiap kursi denah. Di HP, otomatis fokus ke section member dengan peta orientasi 4 section.
- **Link langsung per tim (`/tim/[no]`):** Untuk dibagikan PIC ke grup WA kelompok.
- **Mode terang kontras tinggi:** Toggle kontras tinggi agar mudah dibaca di pintu aula yang terang.
- **Privasi ketat:** Data publik (`/api/public/seats` & koleksi `publicSeats`) tidak pernah memuat NIM, No WhatsApp, Email, Universitas, atau Role Teknis.

### Konsol Admin (`/admin`)
- **Impor CSV (Papa Parse di browser):** Daftar Tim, Data Member (otomatis membuang kolom sensitif WA/Email/Universitas/Kode Undangan/Link Grup WA), RSVP (cocokkan NIM → Nama+Tim → sisanya masuk Umum), dan Presensi Hari H.
- **Susun Otomatis (`assignSeats`):**
  - Ukuran tim dihitung dari anggota hadir saja; tim tidak pernah dipecah lintas baris/section.
  - Urutan pengisian Section A→D, baris 1→8, kursi 1→6; tim terbesar dahulu (4→3→2→1), lalu urut PIC dan nomor tim; Leader duduk pertama.
  - First-fit baris sehingga tim 4 berpasangan dengan tim 2 dan tim 3 berpasangan dua-dua.
  - Peserta Umum ditempatkan setelah semua tim secara berkelompok.
  - Kelebihan kapasitas (> 192) masuk daftar **Belum dapat kursi** tanpa memotong tim.
- **Mode Hari H:** **Isi celah** (default setelah publikasi — tidak menggeser kursi terpublikasi, anggota walk-in ditempatkan di sebelah timnya jika tersedia) dan **Susun ulang total** (dengan modal konfirmasi jumlah kursi berubah).
- **Atur Manual:** Klik-untuk-tukar/pindah kursi (otomatis terkunci) dan **Drag & Drop satu tim sekaligus** ke baris tujuan.
- **Publikasi, Versi & Rollback:** Setiap publikasi membuat snapshot versi yang bisa dipulihkan kembali, plus log perubahan sederhana.
- **Ekspor:** Unduh CSV denah (kode kursi, nama, tim, PIC) dan **Versi Cetak A4 per Section**.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:3000` (halaman publik) dan `http://localhost:3000/admin` (konsol admin).

### Mode Demo Lokal (Tanpa Firebase)
Jika `.env.local` belum diisi, aplikasi otomatis berjalan dalam **Mode Demo Lokal** menggunakan dataset simulasi sesuai PRD (294 member, 97 tim, 112 RSVP ya + 4 Umum) yang disimpan di `.local-demo-db.json`.

### Setup Produksi dengan Firebase
1. Salin `.env.example` menjadi `.env.local` dan isi kredensial **Firebase Web App** (`NEXT_PUBLIC_FIREBASE_*`) serta **Firebase Admin SDK** (`FIREBASE_ADMIN_*` untuk fitur cari NIM aman di server).
2. Aktifkan **Google Sign-In** di Firebase Authentication.
3. Buat dokumen admin pertama di Firestore pada koleksi `admins` dengan Document ID berupa email huruf kecil (misalnya `admins/serlin@gdgoctup.org`) berisi:
   ```json
   {
     "email": "serlin@gdgoctup.org",
     "name": "Serlin Aprilia",
     "role": "admin",
     "addedAt": "2026-12-16T08:00:00+07:00"
   }
   ```
4. Deploy Firestore Security Rules:
   ```bash
   npx firebase-tools@latest deploy --only firestore:rules
   ```

## Pengujian

```bash
npm test
npm run typecheck
npm run build
```
