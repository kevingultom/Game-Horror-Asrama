/* ===== PENUNGGU — Intro Cutscene Engine (image-based) ===== */
(function () {
  const A = () => window.GameAudio || { thunder(){}, womanScream(){} };
  const BASE = "assets/scenes/";

  // tiap adegan = satu gambar ilustrasi + narasi + SFX
  const SCENES = [
    { img: "s0_title", grade: null, title: { yr: "— 2009 —", nm: "ASRAMA PUTRI CEMPAKA" },
      lines: [
        { t: "Tahun 2009. Asrama Putri Cempaka." },
        { t: "Tempat ratusan mahasiswi menitipkan mimpi. Tapi tidak semua mimpi terjaga." },
      ] },
    { img: "s1_alive", grade: "warm",
      lines: [
        { t: "Dari luar, gedung itu tampak hidup. Lampu menyala, tawa di setiap lorong." },
        { t: "Setiap penghuni punya teman. Hampir... setiap penghuni." },
      ] },
    { img: "s2_maya", grade: "cold",
      lines: [
        { t: "Namanya Maya. Kamar 13, lantai paling atas — sudut yang selalu dingin." },
        { t: "Ia datang membawa harapan besar. Ia hanya ingin diterima." },
      ] },
    { img: "s3_bully", grade: "cold",
      lines: [
        { t: "Tapi 'diterima' adalah barang paling mahal di tempat itu." },
        { t: "Mereka menertawakannya. Barangnya dirusak. Namanya dicoret di dinding." },
        { t: "Bisik-bisik mengikutinya ke mana pun ia melangkah." },
      ] },
    { img: "s4_alone", grade: "cold",
      lines: [
        { t: "Tak ada yang membela. Diam adalah pilihan paling aman bagi mereka." },
        { t: "Malam demi malam, Maya merasa semakin kecil — sampai tak ada lagi yang tersisa." },
      ] },
    { img: "s5_night", grade: "blood",
      lines: [
        { t: "Lalu datang malam itu. Hujan turun paling deras sepanjang tahun.", fx: () => A().thunder() },
        { t: "Maya mengunci pintu kamar 13 dari dalam. Untuk terakhir kalinya." },
        { t: "Ia membuka jendela lebar-lebar. Dari lantai paling atas, angin dingin menamparnya." },
        { t: "Satu langkah ke tepi. Tak ada lagi yang menahannya.", hold: 1100 },
        { t: "Tidak ada yang mendengar. Atau mungkin... tak ada yang ingin mendengar.", hold: 900, fx: () => { jolt(); scareFlash(); } },
        { t: "Pagi harinya, tubuhnya ditemukan di bawah — basah, dingin, sendiri.", red: true, fx: () => A().womanScream() },
        { t: "Maya telah pergi — membawa semua luka yang tak pernah sempat didengar." },
      ] },
    { img: "s6_ghost", grade: "cold",
      lines: [
        { t: "Tapi ada yang tak ikut pergi malam itu." },
        { t: "Kemarahan. Kesedihan. Sesuatu tinggal di kamar 13. Menunggu." },
      ] },
    { img: "s7_abandoned", grade: "sick",
      lines: [
        { t: "Satu per satu penghuni pindah. Katanya, malam hari masih terdengar isak tangis dari atas." },
        { t: "Akhirnya Cempaka ditutup, dipagari, dilupakan." },
      ] },
    { img: "s8_explorer", grade: "cold",
      lines: [
        { t: "Lima belas tahun kemudian." },
        { t: "Kau — penjelajah tempat angker — berdiri di depan gerbang berkaratnya." },
        { t: "“Akhirnya... ada juga yang datang menemaniku.”", red: true },
        { t: "Kau menyalakan senter. Lalu melangkah masuk." },
      ] },
  ];

  // pakai .png kalau ada, kalau tidak pakai .svg bawaan
  function resolveImg(base) {
    return new Promise((res) => {
      const png = BASE + base + ".png";
      const im = new Image();
      im.onload = () => res(png);
      im.onerror = () => res(BASE + base + ".svg");
      im.src = png;
    });
  }
  function preload(url) { return new Promise((res) => { const im = new Image(); im.onload = im.onerror = () => res(url); im.src = url; }); }

  // engine
  let idx = 0, skipped = false, running = false;
  let typing = false, ff = false, advanceResolve = null; // ff = percepat baris yang sedang diketik
  let storyEl, imgEl, overlayEl, gradeEl, textEl, skipBtn, flashEl, hintEl;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // tunggu `ms`, tapi bisa dipotong oleh klik (untuk lompat ke baris berikutnya)
  function waitOrClick(ms) {
    return new Promise((res) => {
      let done = false;
      const t = setTimeout(finish, ms);
      function finish() { if (done) return; done = true; advanceResolve = null; clearTimeout(t); res(); }
      advanceResolve = finish;
    });
  }

  // klik di mana saja: percepat teks, lalu lanjut
  function advanceClick() {
    if (!running || skipped) return;
    if (hintEl && !hintEl.classList.contains("gone")) hintEl.classList.add("gone");
    if (typing) { ff = true; return; }        // sedang mengetik -> tampilkan penuh
    if (advanceResolve) advanceResolve();      // sedang jeda baca -> lanjut baris berikutnya
  }

  function jolt() { if (storyEl) { storyEl.classList.add("jolt"); setTimeout(() => storyEl.classList.remove("jolt"), 420); } }
  function scareFlash() { if (flashEl) { flashEl.classList.remove("go"); void flashEl.offsetWidth; flashEl.classList.add("go"); } }

  async function typeLine(line) {
    textEl.className = line.red ? "red" : "";
    const txt = line.t || "";
    const speed = line.red ? 55 : 36;
    typing = true; ff = false;
    for (let i = 0; i < txt.length; i++) {
      if (skipped) { typing = false; return; }
      if (ff) break; // klik -> langsung tampilkan penuh
      textEl.innerHTML = txt.slice(0, i + 1) + '<span class="cursor">▌</span>';
      await sleep(speed);
    }
    textEl.innerHTML = txt + '<span class="cursor">▌</span>';
    typing = false; ff = false;
  }

  async function runScene() {
    if (skipped) return;
    if (idx >= SCENES.length) return endStory();
    const sc = SCENES[idx];

    // fade out gambar lama
    imgEl.classList.remove("visible");
    overlayEl.innerHTML = "";
    await sleep(700);
    if (skipped) return;

    const url = await resolveImg(sc.img);
    imgEl.style.backgroundImage = `url("${url}")`;
    gradeEl.className = "grade" + (sc.grade ? " " + sc.grade : "");

    // judul (adegan 0)
    if (sc.title) {
      overlayEl.innerHTML = `<div class="big-title"><div class="yr">${sc.title.yr}</div><div class="nm">${sc.title.nm}</div></div>`;
    }
    void imgEl.offsetWidth;
    imgEl.classList.add("visible");
    if (sc.title) { await sleep(150); const bt = overlayEl.querySelector(".big-title"); if (bt) bt.classList.add("show"); }
    await waitOrClick(800);

    for (const line of sc.lines) {
      if (skipped) return;
      if (line.fx) try { line.fx(); } catch (e) {}
      await typeLine(line);
      if (skipped) return;
      await waitOrClick(line.hold != null ? line.hold : 1700);
    }
    // preload gambar berikutnya
    if (idx + 1 < SCENES.length) resolveImg(SCENES[idx + 1].img).then(preload);
    idx++;
    runScene();
  }

  function endStory() {
    saveProgress("Bab 1 — Pintu Masuk");
    storyEl.classList.add("hidden");
    if (window.GameAudio) { try { window.GameAudio.stopStoryMusic(700); } catch (e) {} }
    const gp = document.getElementById("gameplay");
    if (gp) gp.classList.remove("hidden");
    if (window.Gameplay) window.Gameplay.start();
  }
  function saveProgress(chapter) {
    try { localStorage.setItem("penunggu_save", JSON.stringify({ chapter, startedAt: new Date().toISOString(), progress: 1 })); } catch (e) {}
  }
  function skip() { if (!running) return; skipped = true; if (advanceResolve) advanceResolve(); endStory(); }

  function start() {
    storyEl = document.getElementById("story");
    imgEl = document.getElementById("scene-img");
    overlayEl = document.getElementById("story-overlay");
    gradeEl = document.getElementById("story-grade");
    textEl = document.getElementById("story-text");
    skipBtn = document.getElementById("story-skip");
    flashEl = document.getElementById("scare-flash");
    hintEl = document.getElementById("story-hint");
    if (!storyEl) return;
    idx = 0; skipped = false; running = true; typing = false; ff = false; advanceResolve = null;
    storyEl.classList.remove("hidden");
    skipBtn.onclick = skip;
    // klik di layar mana saja -> percepat / lanjut (tombol LEWATI dikecualikan)
    storyEl.onclick = (e) => {
      if (skipBtn && (e.target === skipBtn || skipBtn.contains(e.target))) return;
      advanceClick();
    };
    if (window.GameAudio) {
      window.GameAudio.init();
      try { window.GameAudio.storyMusic(); } catch (e) {}
    }
    runScene();
  }

  window.Story = { start };
})();
