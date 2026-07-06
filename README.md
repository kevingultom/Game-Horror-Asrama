# PENUNGGU — Horror Game (Prototype)

Game horror hantu. Tahap saat ini: **halaman awal / main menu** yang responsif untuk desktop dan siap di-deploy.

## Isi
- `index.html` — struktur halaman
- `styles.css` — tema horror (kabut, vignette, noise CRT, judul glitch/flicker, tombol berdarah)
- `script.js` — logika menu + **musik horror procedural** (Web Audio API, tanpa file)
- `assets/` — taruh `music.mp3` di sini kalau mau pakai lagu sendiri (otomatis dipakai menggantikan musik procedural)

## Fitur menu
- **Lanjutkan** — aktif hanya kalau ada save (localStorage). Kalau belum pernah main, otomatis greyed-out.
- **Permainan Baru** — bikin save baru (bab "Prolog").
- **Keluar** — fade ke hitam + coba tutup tab.
- Tombol suara (♪) di kanan bawah buat mute/unmute.
- Layar "Klik untuk masuk" dulu — wajib, karena browser block autoplay audio sampai ada interaksi user.

## Cara jalanin (lokal)
Karena ada audio file-loading, paling aman lewat server kecil:

```powershell
cd D:\Project-Game-Horror
python -m http.server 8080
# buka http://localhost:8080
```

Atau langsung buka `index.html` di browser (musik procedural tetap jalan; cuma music.mp3 yang butuh server).

## Deploy
Folder ini statis murni — bisa langsung di-drop ke Netlify, Vercel, GitHub Pages, atau hosting static apa pun. Tanpa build step.

## Ilustrasi adegan (cutscene)
Tiap bagian prolog adalah **gambar ilustrasi statis** (panel), bukan animasi elemen lagi.
- File gambar ada di `assets/scenes/*.svg` (dibuat oleh `tools/gen-scenes.js` — jalankan `node tools/gen-scenes.js` untuk regenerate).
- **Mau ganti pakai gambar AI / foto sendiri?** Cukup taruh file `.png` dengan nama yang sama di `assets/scenes/` (mis. `s6_ghost.png`). Game otomatis memakai `.png` kalau ada, dan jatuh ke `.svg` kalau tidak.
- Daftar panel: `s0_title`, `s1_alive`, `s2_maya`, `s3_bully`, `s4_alone`, `s5_night`, `s6_ghost`, `s7_abandoned`, `s8_explorer`.

## Musik
Default: musik horror dibangkitkan real-time (drone bass berdenyut, angin, detak jantung, ketukan creepy acak). Mau ganti lagu sendiri? Taruh file di `assets/music.mp3`.

## Roadmap
- [ ] Scene gameplay setelah "Permainan Baru"
- [ ] Sistem save lebih lengkap (slot, timestamp)
- [ ] Setting (volume, fullscreen)
- [ ] Intro cutscene
