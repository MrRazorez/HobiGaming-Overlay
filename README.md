# **SELAMAT DATANG DI HOBIGAMING!!!**
Di repository ini berisi kumpulan-kumpulan overlay untuk OBS Studio, PRISM Live Studio, dan aplikasi streaming lainnya beserta remote control yang bisa diakses melalui Smartphone menggunakan Browser. Overlay ini bisa dijalankan secara lokal tanpa perlu berlangganan seperti di situs-situs resmi penyedia overlay. Overlay ini tidak perlu menggunakan Stream Deck. Cukup mengakses link untuk remote control di browser, maka overlay siap dioperasikan. Sangat cocok buat streamer yang gak punya Stream Deck.

**PERINGATAN**
---
Untuk menggunakan overlay yang berjalan di jaringan lokal (tanpa perlu akses internet), dibutuhkan orang yang paham cara pake Command Prompt, Powershell, atau Terminal. Karena, instalasi ini bisa dibilang agak ribet. Tapi, jangan khawatir!! Program ini dah gua bikin simple biar orang awam bisa pake overlay ini. Kalo butuh pendampingan buat nginstal2, bisa DM gua di [Instagram](https://www.instagram.com/minggus.3gp).

SYSTEM REQUIREMENTS
---
1. ###### Sistem operasi Windows 10/11 dan Android (sistem operasi mobile lain harusnya bisa)
2. ###### Node.JS versi terbaru (disarankan ambil versi LTS)
   ###### Untuk Download, bisa klik [link Node.JS](https://nodejs.org/en/download) ini
3. ###### OBS Studio, PRISM Live Studio, atau aplikasi lainnya
4. ###### Smartphone dan PC harus terhubung dalam satu jaringan Wi-Fi 

DAFTAR OVERLAY YANG TERSEDIA
---

1. ###### **Counter Overlay**, overlay penghitung yang bisa digunakan untuk sesi livestream tertentu, misal menghitung total game over setiap main Elden Rings (Death Count), menghitung total kemenangan setiap main Delta Force (Win Count), dan lain-lain.
2. ###### **Memeboard Overlay**, overlay untuk emoji dalam bentuk meme. overlay ini mendukung pemutaran Audio-Only dan Video. sangat cocok buat streamer yang suka gimmick. Buat contoh, bisa lihat [klip Reza Auditore](https://www.youtube.com/shorts/o50d4dkGy44).
3. ###### **Music Player Overlay**, overlay pemutar musik tanpa harus terintegrasi ke YouTube Music, Spotify, dan aplikasi musik sejenis. CATATAN : pemutar ini wajib berformat mp4!

TUTORIAL INSTALASI
---

1. ###### Pastikan udah nginstal Node.JS

2. ###### Cari dan Klik HobiGaming-Overlay di Tab Releases
![alt text](<Screenshot 2026-12-09 131921.png>)

3. ###### Pilih salah satu overlay yang mau dipake. Misal, music-player-overlay
![alt text](<Screenshot 2026-12-09 132309.png>)

4. ###### Extract zip yang sudah dipilih dan didownload, lalu buka foldernya. Terakhir, klik kanan dan pilih Terminal (jika di Windows kalian ada). buat pengguna selain Windows, bisa menyesuaikan
![alt text](<Screenshot 2026-12-09 133041.png>)

5. ###### Jalankan script wajib di bawah ini
```bash
npm run setup
```

6. ###### Dikarenakan baru pertama kali setup, cukup jalankan script ini
```bash
npm run build
npm start
```

7. ###### Program ini secara gak langsung bakalan ngebuat server lokal sendiri. Nanti hasilnya bakalan kayak gini.
![alt text](<Screenshot 2026-12-09 133938.png>)

8. ###### **Overlay dah siap digunakan! Tinggal masukin link overlay ke Browser Overlay milik OBS Studio, terus Scan QR Code lewat Smartphone buat akses remote control, dah kelar!**

9. ###### Jika semua sudah di-setup dan selesai pemakaian, setelahnya hanya perlu menjalankan script ini jika ingin kembali menggunakan lagi
```bash
npm start
```

**CATATAN :** Ketika baru pertama kali gunain overlay, biasanya program minta ngatur jaringan Wi-Fi di file **.env** dulu. Ikuti aja instruksi yang diminta. Gak susah kok! **:)**