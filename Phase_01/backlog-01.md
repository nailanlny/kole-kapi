# Backlog MVP — Central API Repository

## 1. Target MVP

Developer mengunggah collection dan environment. BA, QA, PO, atau pihak eksternal yang diberi akses dapat mengunduh versi terbaru melalui halaman project yang sama.

**Skenario utama:**

1. Developer mengunggah collection berisi API A, B, C.
2. Developer berikutnya mengunggah perubahan B dan C.
3. Sistem menampilkan perubahan sebelum disimpan.
4. Setelah dipublikasikan, collection terbaru tetap berisi A, B terbaru, dan C terbaru.
5. Pengguna bisa mengunduh collection terbaru maupun revisi sebelumnya.

“Terbaru” berarti **revisi terakhir yang dipublikasikan**, bukan jaminan bahwa API sudah diuji atau sesuai dengan deployment.

## 2. Batas Scope

| Area            | Keputusan MVP                                                           |
| --------------- | ----------------------------------------------------------------------- |
| Workspace       | Satu workspace bersama                                                  |
| Project         | Bisa memiliki beberapa project/application                              |
| Format          | Postman Collection JSON dan Environment JSON                            |
| Akses           | Admin, Editor, Viewer                                                   |
| Collection      | Upload, preview perubahan, publish, download, riwayat                   |
| Update sebagian | Request yang tidak disertakan tetap dipertahankan                       |
| Environment     | Upload versi lengkap, download, riwayat                                 |
| Kepemilikan     | Data milik workspace; tetap tersedia ketika akun uploader dinonaktifkan |
| Distribusi      | Halaman project tetap dengan login                                      |

Environment MVP berupa **template konfigurasi**: misalnya base URL dan nama variabel. Token, password, dan API key diisi pengguna di perangkat masing-masing.

## 3. Backlog Wajib

Setiap baris dapat dijadikan satu tiket, lalu dipecah menjadi pekerjaan tampilan dan penyimpanan bila diperlukan.

### Epic 1 — Akses dan Project

| ID     | Backlog                                 | Kriteria selesai                                                                                                         |
| ------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| MVP-01 | Login dan pengelolaan anggota sederhana | Admin dapat menambah serta menonaktifkan anggota; anggota nonaktif tidak dapat mengakses sistem                          |
| MVP-02 | Pembagian hak akses                     | Admin mengelola anggota; Editor mengunggah dan publish; Viewer melihat dan mengunduh. Akses diperiksa juga saat download |
| MVP-03 | Membuat dan melihat project             | Admin dapat membuat project dengan nama serta deskripsi; pengguna hanya melihat project yang diberikan kepadanya         |
| MVP-04 | Kepemilikan data workspace              | Menonaktifkan uploader tidak menghapus project, collection, environment, atau riwayatnya                                 |

### Epic 2 — Penyimpanan Collection

| ID     | Backlog                               | Kriteria selesai                                                                                                                |
| ------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| MVP-05 | Membuat collection dan upload pertama | Editor memilih project, memberi nama collection, dan mengunggah file; file tidak valid ditolak dengan alasan yang jelas         |
| MVP-06 | Halaman detail collection             | Menampilkan daftar request, method, URL, revisi terbaru, waktu publish, dan uploader                                            |
| MVP-07 | Download collection terbaru           | File unduhan dapat diimpor kembali dan mempertahankan konfigurasi request, struktur folder, serta pengaturan yang didukung      |
| MVP-08 | Riwayat revisi                        | Setiap publish menghasilkan nomor revisi otomatis, catatan perubahan, waktu, dan uploader; revisi sebelumnya tetap bisa diunduh |

### Epic 3 — Update Sebagian Tanpa Kehilangan API

| ID     | Backlog                                     | Kriteria selesai                                                                                                |
| ------ | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| MVP-09 | Upload pembaruan ke collection yang dipilih | Editor memilih collection tujuan; upload tidak langsung mengganti versi aktif                                   |
| MVP-10 | Preview perubahan                           | Menampilkan request baru, berubah, tidak berubah, dan request lama yang tidak disertakan                        |
| MVP-11 | Memastikan pasangan request                 | Sistem menyarankan pencocokan request; pasangan ambigu harus dipilih Editor sebelum publish                     |
| MVP-12 | Menggabungkan pembaruan                     | Request lama yang tidak disertakan tetap ada; request yang dipilih untuk diperbarui menggunakan isi baru        |
| MVP-13 | Menghapus request secara eksplisit          | Editor dapat memilih request untuk dikeluarkan dari versi aktif; penghapusan terlihat dalam preview dan riwayat |
| MVP-14 | Publish revisi secara utuh                  | Publikasi menyimpan hasil gabungan sebagai revisi baru; jika gagal, versi aktif sebelumnya tetap utuh           |
| MVP-15 | Mencegah pembaruan saling menimpa           | Jika versi aktif berubah sejak preview dibuat, Editor diminta meninjau ulang sebelum publish                    |

**Aturan penting penggabungan:**

- Request yang tidak ada dalam upload **tetap dipertahankan**.
- Request baru ditambahkan; request yang cocok diperbarui setelah preview.
- Jangan hanya mengandalkan `method + URL`: satu endpoint bisa memiliki beberapa contoh request.
- Jika pencocokan meragukan, Editor memilih “perbarui request yang ada” atau “tambahkan sebagai request baru”.
- Perubahan pengaturan bersama, seperti auth, variabel collection, dan script folder, ikut ditampilkan untuk ditinjau karena bisa memengaruhi request lama.

### Epic 4 — Environment

| ID     | Backlog                        | Kriteria selesai                                                                                                               |
| ------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| MVP-16 | Upload environment per project | Editor dapat membuat environment bernama Development, Staging, atau nama lain dengan mengunggah file valid                     |
| MVP-17 | Update dan riwayat environment | Upload diperlakukan sebagai versi lengkap; preview menunjukkan variabel yang ditambah, berubah, dan hilang sebelum publish     |
| MVP-18 | Download environment           | Pengguna berizin dapat mengunduh versi terbaru maupun versi sebelumnya; variabel rahasia yang ditandai disimpan tanpa nilainya |

**Penyederhanaan:** penggabungan parsial hanya berlaku untuk collection. Environment menggunakan penggantian versi lengkap agar aturan MVP tetap sederhana.

### Epic 5 — Ketahanan Data dan Pilot

| ID     | Backlog              | Kriteria selesai                                                                                                    |
| ------ | -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| MVP-19 | Backup dan pemulihan | Data serta file memiliki backup; proses pemulihan berhasil dicoba                                                   |
| MVP-20 | Uji alur nyata       | Developer upload → update sebagian → Viewer download → hasil diimpor kembali, dengan isi sesuai revisi yang dipilih |

## 4. Urutan Pengerjaan

### Tahap 1 — Alur dasar sudah bisa dipakai

Kerjakan **MVP-01 sampai MVP-08**.

**Hasil:** tim dapat menyimpan collection terpusat, mengunduh versi terbaru, dan membuka riwayat.

### Tahap 2 — Selesaikan masalah update sebagian

Kerjakan **MVP-09 sampai MVP-15**.

**Hasil:** upload B dan C tidak menghilangkan A. Ini bagian yang paling perlu diprioritaskan setelah alur dasar berjalan.

### Tahap 3 — Lengkapi kebutuhan pilot

Kerjakan **MVP-16 sampai MVP-20**.

**Hasil:** collection dan environment siap dicoba oleh satu tim dengan data nyata.

## 5. Halaman Minimum

1. **Login**
2. **Daftar project**
3. **Detail project** — tab Collections dan Environments
4. **Detail collection/environment** — versi aktif, download, riwayat
5. **Upload dan preview perubahan**
6. **Pengelolaan anggota dan akses project**

Riwayat dan daftar request bisa menjadi bagian halaman detail; belum perlu halaman terpisah.

## 6. Ditunda Setelah MVP

- Dukungan Insomnia dan OpenAPI.
- Konversi antarformat.
- Banyak organisasi/workspace.
- Public link tanpa login.
- Menjalankan atau menguji API.
- Editor request seperti Postman.
- Sinkronisasi otomatis dengan Git atau API client.
- Komentar, notifikasi, dan approval berlapis.
- Visual diff sampai per baris.
- Pengelolaan secret terpusat.
- Label release aplikasi dan penggabungan collection–environment menjadi paket release.

## 7. Checklist MVP Siap Pilot

- [ ] Upload awal A, B, C berhasil.
- [ ] Upload perubahan B, C menghasilkan A, B terbaru, C terbaru.
- [ ] A hanya hilang ketika Editor memilih menghapusnya.
- [ ] Request ambigu tidak tertimpa diam-diam.
- [ ] Collection hasil download dapat diimpor kembali.
- [ ] Revisi lama tetap dapat diunduh.
- [ ] Environment terbaru dan riwayat tersedia.
- [ ] Viewer bisa download tetapi tidak bisa mengubah.
- [ ] Akun uploader dinonaktifkan, data tetap tersedia.
- [ ] Backup berhasil dipulihkan.

**Ukuran keberhasilan pilot:** BA/QA dapat mengambil collection terbaru dari halaman project tanpa meminta developer mengirim ulang file.
