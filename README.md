# Kole-Kapi

Central API Repository untuk menyimpan dan membagikan Postman Collection serta Environment melalui halaman project dengan login.

## Status

Tahap persiapan. Belum ada implementasi aplikasi, database, atau deployment. Aplikasi membutuhkan lingkungan dev dan production yang terpisah.

## Acuan project

[Backlog MVP](Phase_01/backlog-01.md) menjadi acuan scope dan kriteria selesai. Dokumen usulan teknologi dan rencana implementasi disimpan lokal di `docs/` dan tidak disertakan dalam repository.

## Keamanan repository

File konfigurasi `.env`, kunci privat, backup, upload pengguna, serta konfigurasi lokal dikecualikan melalui `.gitignore`. File contoh `.env.example` hanya boleh berisi nilai contoh tanpa rahasia.

## Aturan utama

- Data milik workspace dan tetap tersedia ketika uploader dinonaktifkan.
- Request yang tidak disertakan pada pembaruan tetap dipertahankan.
- Setiap publish menghasilkan revisi utuh; revisi lama tetap dapat diunduh.
- Terbaru berarti revisi terakhir yang dipublikasikan.
- Environment merupakan template tanpa nilai variabel rahasia yang ditandai.
- Fitur di luar backlog dicatat sebagai usulan, bukan bagian implementasi MVP.
