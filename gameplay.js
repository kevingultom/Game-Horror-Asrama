/* ===== PENUNGGU — Gameplay Bab 1 : First Person (POV mata) =====
 * Pemain berdiri di gerbang luar Asrama Cempaka, malam, hujan deras,
 * memegang senter (klik kanan: nyala/mati), bisa jalan bebas (WASD + mouse).
 * Dibangun dengan Three.js (r128) + PointerLockControls.
 * Referensi rasa: Outlast / Amnesia — gelap, senter jadi satu-satunya andalan.
 * ============================================================= */
(function () {
  // ---- SAVE / RESUME ----
  // Versi struktur snapshot. Naikkan kalau ada perubahan world yang bikin
  // posisi/lantai lama jadi tidak valid (mis. layout kamar berubah).
  // Versi tidak cocok -> tetap masuk gameplay (tidak balik ke menu), tapi
  // pakai posisi awal supaya pemain tidak "nyangkut di tembok baru".
  const SAVE_KEY_GP = "penunggu_save";
  const SAVE_VERSION = 6;
  let pendingSnapshot = null;       // snapshot yg mau di-apply setelah build()
  let autosaveTimer = null;
  let resumeMode = false;           // true kalau start() dipanggil resume
  let applyingSnapshot = false;     // true selama restore; suppress autosave biar tidak menimpa
  let lt3Triggered = false;         // true setelah teriakan lantai 3 dimainkan (sekali per simpanan)

  let started = false, active = false;
  let renderer, scene, camera, controls, clock;
  let flashlight, flOn = false, hemi, lampLight;
  let rain, rPos, rVel; const RN = 1800, RLEN = 0.65;
  const keys = {};
  let bobPhase = 0;
  let objEl, flStateEl, lightningEl, hudEl, startEl, staminaFill;
  let lightningTimer = null;
  let hasEverLocked = false, paused = false, pauseBound = false;

  // ---- key & inventory ----
  let keyMesh = null, keyLight = null, keyTime = 0, keyPos = null;
  const inventory = [];
  let invOpen = false, invBound = false;
  let promptEl = null, toastEl = null, toastTimer = null;
  let doorOpened = false;

  // ---- kunci atap (kamar 13 / Maya) + pintu terkunci ke lt4 ----
  let roofKeyMesh = null, roofKeyLight = null, roofKeyPos = null;
  let roofDoorOpen = false, roofDoorLocked = true, roofDoorAngle = 0, roofDoorTarget = 0;
  let roofGateMesh = null, roofGateAABB = null;
  const MAYA_ROOM_X = -5.0, MAYA_ROOM_Z = -68.5;  // kamar 313 (Maya), lt3 (f=2), sisi barat slot 13
  const ROOFGATE_X = 1.225, ROOFGATE_Z = 1.5;      // pintu terkunci bulkhead atap (lt4), sejajar flight naik (timur)

  // ---- INTERIOR (masuk ke dalam gedung) ----
  let mode = "outdoor";              // "outdoor" | "indoor"
  let interiorBuilt = false;
  let floorGroups = [];              // 3 lantai kamar + 1 atap
  let currentFloor = 0;
  let floorAABBs = [[], [], [], []];     // kotak collision (XZ) per lantai (3 lantai + atap)
  let mainDoorPos = null;            // posisi pintu utama (teras tengah, lantai 1)
  let mainDoorColId = -1;            // collider pintu utama
  let interiorHemi = null;           // ambient light interior
  let stairGroup = null;             // geometri tangga (selalu terlihat)
  let stairwells = [];               // {x0,x1,zBot,zTop,bottomFloor}
  let stairAABBs = [];               // dinding samping tangga (collision, per-band lantai)
  let indoorLights = [];             // lampu koridor (berkedip)
  let doors = [];                    // pintu kamar (interaktif, bisa dibuka)
  let doorColliders = [];            // collision pintu (aktif saat tertutup)
  const builtPartitions = new Set(); // bidang partisi yg sudah dibangun (cegah dinding dobel/z-fighting)
  let outdoorObjs = null;            // referensi objek outdoor (disembunyikan saat masuk)
  let floorEl = null;                // HUD indikator lantai
  let fadeEl = null;                 // overlay fade hitam
  let transitioning = false;
  let indoorWhisperTimer = null;
  const FLOORS = 4;                  // lt1, lt2, lt3 (kamar) + lt4 (atap)
  const FLOOR_H = 3.4;               // tinggi langit-langit
  const FLOOR_GAP = 3.9;             // jarak vertikal antar lantai
  const PLAYER_R = 0.34;             // radius collision pemain

  // ---- senter & stamina ----
  const FL_ON = 7.6;                 // intensitas senter saat nyala (lebih cerah)
  const WALK = 2.8, RUN = 5.2;       // kecepatan jalan / lari (m/s)
  const STA_MAX = 100;
  const STA_DRAIN = 26;              // berkurang per detik saat lari (~4 dtk dari penuh)
  const STA_REGEN = 7;               // pulih per detik saat tidak lari (~14 dtk penuh dari kosong)
  const STA_RECOVER = 35;            // stamina min sebelum bisa lari lagi setelah kehabisan
  let stamina = STA_MAX, exhausted = false;

  // ---- lompat / jongkok / tiarap ----
  let stance = "stand";              // "stand" | "crouch" | "prone"
  let eyeH = 1.7, jumpVel = 0, jumpOff = 0, grounded = true, feetY = 0;
  let ctrlDown = false, lastCtrlTap = 0;
  const DOUBLE_TAP_MS = 300;         // jeda maks antar tap untuk dianggap tiarap
  const STAND_H = 1.7, CROUCH_H = 1.0, PRONE_H = 0.45;
  const GRAV = 18, JUMP_V = 6.0;

  // ---- viewmodel senter & animasi ----
  let viewmodel, lensMat;
  let vmTime = 0, swayX = 0, swayY = 0, prevYaw = 0, prevPitch = 0;
  let stepAcc = 0;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function el(id) { return document.getElementById(id); }

  /* -------- API -------- */
  function start(opts) {
    opts = opts || {};
    resumeMode = !!opts.resume;
    const gp = el("gameplay");
    if (gp) gp.classList.remove("hidden");
    if (!started) build();
    else if (!resumeMode) resetForNewGame();   // world sudah ada, tapi mulai permainan baru -> reset
    // kalau resume & ada snapshot tersimpan, restore world state sebelum tampilkan overlay
    if (resumeMode) {
      const snap = readSnapshot();
      if (snap) applySnapshot(snap);
      updateStartOverlayForResume();
    }
    // tampilkan prompt mulai (pointer-lock butuh klik dari user gesture)
    if (startEl) { startEl.classList.remove("hidden"); startEl.style.opacity = "1"; }
  }

  // Ubah label overlay "BAB 1 — PINTU MASUK" jadi "LANJUTKAN" saat resume.
  function updateStartOverlayForResume() {
    if (!startEl) return;
    const title = startEl.querySelector(".gs-title");
    const sub = startEl.querySelector(".gs-sub");
    const story = startEl.querySelector(".gs-story");
    const btn = startEl.querySelector("#gs-btn");
    if (title) title.textContent = "LANJUTKAN";
    if (sub) sub.textContent = "— permainan tersimpan —";
    if (story) story.innerHTML = "Kau kembali ke tempat terakhir kau berhenti.<br />Tarik napas... lalu masuk lagi.";
    if (btn) btn.textContent = "KLIK UNTUK LANJUT";
  }
  // Kembalikan teks overlay ke default "permainan baru" (mis. setelah sesi resume).
  function restoreStartOverlayDefault() {
    if (!startEl) return;
    const title = startEl.querySelector(".gs-title");
    const sub = startEl.querySelector(".gs-sub");
    const story = startEl.querySelector(".gs-story");
    const btn = startEl.querySelector("#gs-btn");
    if (title) title.textContent = "BAB 1";
    if (sub) sub.textContent = "— PINTU MASUK —";
    if (story) story.innerHTML = "Hujan turun deras. Gerbang berkarat itu menjulang di hadapanmu.<br />Hanya senter di tanganmu yang menemani.";
    if (btn) btn.textContent = "KLIK UNTUK MASUK";
  }

  // Reset state runtime ke kondisi awal TANPA membangun ulang geometri (world
  // statis tetap dipakai). Dipanggil dari start() saat "permainan baru" padahal
  // world sudah pernah dibangun di sesi halaman ini — tanpa ini pemain malah
  // melanjutkan posisi/kunci/lantai/pintu dari permainan sebelumnya.
  function resetForNewGame() {
    // --- kembalikan tampilan ke luar ruangan ---
    for (let i = 0; i < floorGroups.length; i++) floorGroups[i].visible = false;
    if (interiorHemi) interiorHemi.visible = false;
    if (stairGroup) stairGroup.visible = false;   // tangga interior jangan muncul di gerbang
    if (outdoorObjs) outdoorObjs.forEach((o) => { o.visible = true; });
    if (scene) {
      scene.background = new THREE.Color(0x05060a);
      scene.fog = new THREE.FogExp2(0x05060a, 0.055);
    }
    mode = "outdoor";
    currentFloor = 0;

    // --- tutup semua pintu (kamar + utama) ---
    for (let i = 0; i < doors.length; i++) { doors[i].open = false; doors[i].target = 0; doors[i].angle = 0; if (doors[i].pivot) doors[i].pivot.rotation.y = 0; }
    for (let i = 0; i < doorColliders.length; i++) doorColliders[i].open = false;

    // --- inventory & kunci ---
    inventory.length = 0;
    closeInventory();
    if (!keyMesh) buildKey();   // munculkan lagi kunci yang dulu sudah diambil
    // kunci atap & gerbang lt4: kunci ulang + munculkan lagi kuncinya
    roofDoorOpen = false;
    if (interiorBuilt) {
      relockRoofGate();
      if (!roofKeyMesh) buildRoofKey();
    }

    // --- senter mati ---
    flOn = false;
    if (flashlight) flashlight.intensity = 0;
    if (flStateEl) { flStateEl.textContent = "MATI"; flStateEl.className = "off"; }

    // --- state pemain ---
    doorOpened = false;
    lt3Triggered = false;
    transitioning = false;
    stance = "stand";
    eyeH = STAND_H;
    jumpVel = 0; jumpOff = 0; grounded = true; feetY = 0;
    stamina = STA_MAX; exhausted = false;
    if (camera) { camera.position.set(0, 1.7, 12); camera.rotation.set(0, 0, 0); }

    // --- timer, audio, HUD ---
    clearTimeout(indoorWhisperTimer);
    if (window.GameAudio) { try { window.GameAudio.rainDuck(false); } catch (e) {} }
    if (floorEl) floorEl.style.display = "none";
    if (objEl) { objEl.dataset.done = "0"; objEl.textContent = "Cari kunci di sekitar halaman."; objEl.style.color = "#cfc6b8"; }
    restoreStartOverlayDefault();
  }

  /* -------- SNAPSHOT -------- */
  function readSnapshot() {
    try {
      const raw = localStorage.getItem(SAVE_KEY_GP);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return null;
      return data;
    } catch (e) { return null; }
  }

  // Ambil state saat ini -> object plain
  function makeSnapshot() {
    const co = controls && controls.getObject ? controls.getObject() : null;
    const pos = co ? co.position : (camera ? camera.position : null);
    // Baca yaw/pitch dengan urutan Euler 'YXZ' — SAMA dengan konvensi
    // PointerLockControls. Pakai rotation.y/.x (urutan default 'XYZ') ikut
    // membawa komponen roll (z) yang lalu hilang saat restore -> orientasi
    // bisa miring/terbalik sendiri saat lanjut main.
    let yaw = 0, pitch = 0;
    if (camera) {
      const e = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ");
      yaw = e.y; pitch = e.x;
    }
    return {
      v: SAVE_VERSION,
      chapter: "Bab 1 — Pintu Masuk",
      progress: 1,
      inGameplay: true,
      savedAt: new Date().toISOString(),
      state: {
        mode: mode,
        currentFloor: currentFloor,
        pos: pos ? [pos.x, pos.y, pos.z] : null,
        yaw: yaw,
        pitch: pitch,
        flOn: !!flOn,
        stance: stance,
        stamina: stamina,
        doorOpened: !!doorOpened,
        hasEverLocked: !!hasEverLocked,
        inventory: inventory.map((it) => ({ id: it.id, name: it.name, icon: it.icon })),
        keyPickedUp: !keyMesh,
        roofKeyPickedUp: !roofKeyMesh,
        roofDoorLocked: !!roofDoorLocked,
        roofDoorOpen: !!roofDoorOpen,
        lt3Triggered: !!lt3Triggered,
      },
    };
  }

  function persistSave() {
    if (!started || applyingSnapshot) return;
    try { localStorage.setItem(SAVE_KEY_GP, JSON.stringify(makeSnapshot())); } catch (e) {}
  }

  // Apply snapshot ke world. Dipanggil setelah build() sebelum animate jalan.
  function applySnapshot(data) {
    if (!data || !data.state) return;
    // Versi tidak cocok -> tetap di gameplay tapi pakai spawn default.
    // Tujuannya: pemain tetap tidak harus replay intro / cerita.
    if (data.v !== SAVE_VERSION) {
      try { toast("Permainan diperbarui — disesuaikan dari awal Bab 1.", "#ffd99a"); } catch (e) {}
      // tulis ulang dengan versi baru biar tidak nge-spam toast
      persistSave();
      return;
    }
    applyingSnapshot = true;
    try { _applySnapshotImpl(data); } finally { applyingSnapshot = false; }
    // simpan ulang state yg sudah konsisten supaya save selalu valid
    persistSave();
  }
  function _applySnapshotImpl(data) {
    const s = data.state;

    // inventory + kunci di tanah
    if (Array.isArray(s.inventory)) {
      inventory.length = 0;
      for (const it of s.inventory) inventory.push(it);
    }
    if (s.keyPickedUp && keyMesh) {
      try { scene.remove(keyMesh); } catch (e) {}
      if (keyLight) { try { scene.remove(keyLight); } catch (e) {} keyLight = null; }
      keyMesh = null;
    }

    // pintu utama outdoor
    doorOpened = !!s.doorOpened;

    // mode (outdoor / indoor)
    if (s.mode === "indoor") {
      // pastikan interior dibangun & objek outdoor disembunyikan
      if (!interiorBuilt) {
        outdoorObjs = scene.children.filter((o) => o !== controls.getObject());
        buildInterior();
      }
      if (outdoorObjs) outdoorObjs.forEach((o) => { o.visible = false; });
      if (interiorHemi) interiorHemi.visible = true;
      if (stairGroup) stairGroup.visible = true;
      scene.background = new THREE.Color(0x010103);
      scene.fog = new THREE.FogExp2(0x010103, 0.085);
      mode = "indoor";
      // kunci atap & gerbang lt4: pulihkan status dari snapshot
      if (s.roofKeyPickedUp && roofKeyMesh) {
        try { floorGroups[2].remove(roofKeyMesh); if (roofKeyLight) floorGroups[2].remove(roofKeyLight); } catch (e) {}
        roofKeyMesh = null; roofKeyLight = null;
      }
      applyRoofDoorState(s.roofDoorLocked !== false, !!s.roofDoorOpen);
      const f = clamp(s.currentFloor | 0, 0, FLOORS - 1);
      // jangan reposition — kita atur sendiri dari snapshot
      setFloor(f, false);
      if (floorEl) floorEl.style.display = "block";
      try { if (window.GameAudio) window.GameAudio.stopOutdoorMusic(0); } catch (e) {}
      try { if (window.GameAudio) window.GameAudio.rainDuck(true); } catch (e) {}
      scheduleIndoorWhisper();
      if (objEl) objEl.textContent = "Jelajahi asrama. Naik tangga di ujung lorong (E).";
    } else {
      mode = "outdoor";
      if (stairGroup) stairGroup.visible = false;   // pastikan tangga tersembunyi di luar
      try { if (window.GameAudio) window.GameAudio.rainDuck(false); } catch (e) {}
      if (objEl) {
        objEl.textContent = doorOpened
          ? "Masuk ke dalam..."
          : (s.keyPickedUp ? "Buka pintu masuk gedung (tekan E)." : "Cari kunci di sekitar halaman.");
      }
    }

    // posisi & arah pandang
    const co = controls && controls.getObject ? controls.getObject() : null;
    if (s.pos && co) co.position.set(s.pos[0], s.pos[1], s.pos[2]);
    // Pulihkan arah pandang dengan urutan 'YXZ' (konsisten dgn PointerLockControls)
    // supaya orientasi persis seperti saat disimpan, tanpa terbalik/miring.
    if (camera && (typeof s.yaw === "number" || typeof s.pitch === "number")) {
      const e = new THREE.Euler(
        typeof s.pitch === "number" ? s.pitch : 0,
        typeof s.yaw === "number" ? s.yaw : 0,
        0, "YXZ");
      camera.quaternion.setFromEuler(e);
    }

    // stance & stamina
    if (s.stance === "crouch" || s.stance === "prone" || s.stance === "stand") stance = s.stance;
    if (typeof s.stamina === "number") stamina = clamp(s.stamina, 0, STA_MAX);
    // Sinkronkan eyeH dengan stance saat resume — kalau dibiarkan default (1.7),
    // perhitungan `prevFeetY = p.y - eyeH` di computeIndoorGround pertama akan meleset
    // (terutama saat pemain di tangga sambil jongkok), bikin pemain "jatuh" / teleport.
    eyeH = stance === "prone" ? PRONE_H : stance === "crouch" ? CROUCH_H : STAND_H;
    jumpOff = 0; jumpVel = 0; grounded = true;
    feetY = (s.pos ? s.pos[1] : (camera ? camera.position.y : eyeH)) - eyeH;

    // senter (kalau dulu nyala, nyalakan lagi)
    if (s.flOn && !flOn) {
      try { toggleFlashlight(); } catch (e) {}
    }

    hasEverLocked = !!s.hasEverLocked;
    lt3Triggered = !!s.lt3Triggered;
  }

  function startAutosave() {
    if (autosaveTimer) return;
    autosaveTimer = setInterval(() => { if (active) persistSave(); }, 2500);
  }
  // simpan sekali lagi saat tab/ window ditutup
  window.addEventListener("beforeunload", () => { try { persistSave(); } catch (e) {} });

  /* -------- BUILD WORLD -------- */
  function build() {
    started = true;
    const loading = el("game-loading");
    if (loading) loading.classList.remove("hidden");

    if (!window.THREE || !THREE.PointerLockControls) {
      if (loading) loading.innerHTML = "<p>gagal memuat 3D — periksa koneksi internet</p>";
      return;
    }

    const canvas = el("game-canvas");
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05060a);
    scene.fog = new THREE.FogExp2(0x05060a, 0.055);

    camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 400);
    camera.position.set(0, 1.7, 12);

    clock = new THREE.Clock();

    // ---- cahaya bulan samar ----
    hemi = new THREE.HemisphereLight(0x2a3550, 0x05060a, 0.20);
    scene.add(hemi);
    const moon = new THREE.DirectionalLight(0x435678, 0.10);
    moon.position.set(-8, 20, -6);
    scene.add(moon);

    // ---- kontrol pointer-lock ----
    controls = new THREE.PointerLockControls(camera, document.body);
    scene.add(controls.getObject());

    // ---- senter dipegang (viewmodel) + spotlight dari kepala senter ----
    buildViewmodel();

    // ---- dunia ----
    buildGround();
    buildBuilding();
    buildGate();
    buildFences();
    buildTrees();
    buildLamp();
    buildPuddles();
    buildVegetation();
    buildRain();
    buildKey();

    // ---- HUD refs ----
    hudEl = el("game-hud");
    startEl = el("game-start");
    flStateEl = el("fl-state");
    lightningEl = el("lightning");
    staminaFill = el("stamina-fill");

    promptEl = el("interact-prompt");
    toastEl = el("hud-toast");

    // objektif (dibuat dinamis)
    objEl = document.createElement("div");
    objEl.className = "hud-objective";
    objEl.textContent = "Cari kunci di sekitar halaman.";
    objEl.style.cssText = "display:none;position:absolute;top:22px;left:0;right:0;text-align:center;" +
      "font-family:'Cinzel',serif;letter-spacing:3px;font-size:13px;color:#9a9286;" +
      "text-shadow:0 2px 8px #000;pointer-events:none;";
    if (hudEl) hudEl.appendChild(objEl);

    // indikator lantai (muncul saat di dalam gedung)
    floorEl = document.createElement("div");
    floorEl.className = "hud-floor";
    floorEl.style.cssText = "position:absolute;top:44px;left:0;right:0;text-align:center;" +
      "font-family:'Cinzel',serif;letter-spacing:4px;font-size:12px;color:#6f6a60;" +
      "text-shadow:0 2px 8px #000;pointer-events:none;display:none;";
    if (hudEl) hudEl.appendChild(floorEl);
    ensureFadeOverlay();

    bindEvents();
    if (loading) loading.classList.add("hidden");

    if (window.GameAudio) {
      try {
        window.GameAudio.init();
        window.GameAudio.rainBed();
      } catch (e) {}
    }
    scheduleLightning();
    animate();
  }

  function mat(color, rough, metal) {
    return new THREE.MeshStandardMaterial({ color, roughness: rough != null ? rough : 0.85, metalness: metal != null ? metal : 0.05 });
  }

  // tekstur prosedural (canvas) biar permukaan nggak flat — CC0/dibuat sendiri, jalan offline
  function makeNoiseTexture(o) {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const x = c.getContext("2d");
    x.fillStyle = o.base; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < o.blotches; i++) {
      const r = o.blotchSize * (0.4 + Math.random());
      x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, r, 0, 7);
      x.fillStyle = o.blotchColor.replace("A", (0.02 + Math.random() * o.blotchAlpha).toFixed(2));
      x.fill();
    }
    if (o.streaks) {
      for (let i = 0; i < o.streaks; i++) {
        const sx = Math.random() * 256;
        x.strokeStyle = o.streakColor.replace("A", (0.03 + Math.random() * 0.12).toFixed(2));
        x.lineWidth = 1 + Math.random() * 3;
        x.beginPath(); x.moveTo(sx, 0); x.lineTo(sx + (Math.random() - 0.5) * 20, 256); x.stroke();
      }
    }
    const img = x.getImageData(0, 0, 256, 256), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * o.grain; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    x.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (o.repeat) t.repeat.set(o.repeat, o.repeat);
    return t;
  }

  function buildViewmodel() {
    viewmodel = new THREE.Group();
    const metalM = new THREE.MeshStandardMaterial({ color: 0x33363b, roughness: 0.45, metalness: 0.75 });
    const darkM = new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.8, metalness: 0.3 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.32, 16), metalM);
    body.rotation.x = Math.PI / 2; body.position.set(0, 0, -0.04); viewmodel.add(body);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.15, 12), darkM);
    grip.rotation.x = Math.PI / 2.3; grip.position.set(0, -0.03, 0.1); viewmodel.add(grip);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.05, 0.09, 18), metalM);
    head.rotation.x = Math.PI / 2; head.position.set(0, 0, -0.22); viewmodel.add(head);
    lensMat = new THREE.MeshBasicMaterial({ color: 0x0e0e0e });
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.062, 18), lensMat);
    lens.position.set(0, 0, -0.265); viewmodel.add(lens);

    // pose dasar: bawah-kanan layar, sedikit miring
    viewmodel.position.set(0.28, -0.26, -0.55);
    viewmodel.rotation.set(0.05, -0.06, -0.04);
    camera.add(viewmodel);

    // spotlight keluar dari kepala senter (ikut goyang -> terasa nyata)
    flashlight = new THREE.SpotLight(0xfff3d6, 0, 90, Math.PI / 5.4, 0.42, 1.0);
    flashlight.position.set(0, 0, -0.26);
    viewmodel.add(flashlight);
    flashlight.target.position.set(0, 0, -2.2);
    viewmodel.add(flashlight.target);
  }

  function buildPuddles() {
    const pm = new THREE.MeshStandardMaterial({ color: 0x0a0e14, roughness: 0.06, metalness: 0.9 });
    const spots = [[0, -3, 2.6], [1.6, -10, 1.8], [-2, -15, 2.2], [-1, 3, 1.6], [2.4, -19, 1.5]];
    spots.forEach((s) => {
      const pud = new THREE.Mesh(new THREE.CircleGeometry(s[2], 22), pm);
      pud.rotation.x = -Math.PI / 2;
      pud.position.set(s[0], 0.02, s[1]);
      pud.scale.y = 0.6;
      scene.add(pud);
    });
  }

  function buildGround() {
    const g = new THREE.PlaneGeometry(160, 160);
    const tex = makeNoiseTexture({
      base: "#0d0f13", blotches: 90, blotchSize: 26, blotchColor: "rgba(4,6,10,A)", blotchAlpha: 0.5,
      grain: 16, repeat: 26
    });
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.4, metalness: 0.35 });
    const ground = new THREE.Mesh(g, m);
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    // jalan setapak gerbang -> pintu
    const path = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 36), mat(0x16181d, 0.6, 0.15));
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, 0.01, -6);
    scene.add(path);
  }

  function buildBuilding() {
    const grp = new THREE.Group();
    // fasad utama (beton kotor bernoda) — tekstur prosedural
    const wallTex = makeNoiseTexture({
      base: "#16171c", blotches: 60, blotchSize: 20, blotchColor: "rgba(8,9,13,A)", blotchAlpha: 0.45,
      streaks: 30, streakColor: "rgba(6,7,9,A)", grain: 12, repeat: 1
    });
    wallTex.repeat.set(6, 3);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: wallTex, roughness: 0.95, metalness: 0.0 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(30, 14, 9), bodyMat);
    body.position.set(0, 7, -32);
    grp.add(body);
    // atap
    const roof = new THREE.Mesh(new THREE.BoxGeometry(31, 1.4, 10), mat(0x0a0b0e, 1, 0));
    roof.position.set(0, 14.4, -32);
    grp.add(roof);
    // pintu masuk (recess gelap)
    const door = new THREE.Mesh(new THREE.BoxGeometry(3.4, 5.2, 0.4), mat(0x040405, 1, 0));
    door.position.set(0, 2.6, -27.4);
    grp.add(door);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(4.2, 6, 0.3), mat(0x23242a, 0.9, 0));
    frame.position.set(0, 3, -27.6);
    grp.add(frame);

    // jendela — kebanyakan gelap, sedikit menyala redup (creepy)
    const dark = new THREE.MeshBasicMaterial({ color: 0x0c0d12 });
    const glow = new THREE.MeshBasicMaterial({ color: 0x2a1c08 });
    const glowRed = new THREE.MeshBasicMaterial({ color: 0x2a0a0a });
    const wGeo = new THREE.PlaneGeometry(1.8, 2.4);
    let n = 0;
    for (let row = 0; row < 3; row++) {
      for (let col = -5; col <= 5; col++) {
        if (col === 0) continue;
        const lit = (n === 7) ? glowRed : (n % 9 === 4 ? glow : dark);
        const w = new THREE.Mesh(wGeo, lit);
        w.position.set(col * 2.5, 4.5 + row * 3.6, -27.45);
        grp.add(w);
        n++;
      }
    }
    scene.add(grp);
  }

  function buildGate() {
    const grp = new THREE.Group();
    const stone = mat(0x202228, 0.95, 0.05);
    const iron = mat(0x17191d, 0.6, 0.4);
    // dua pilar
    [-3.4, 3.4].forEach((x) => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.2, 1.1), stone);
      pillar.position.set(x, 2.6, 5);
      grp.add(pillar);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 1.4), stone);
      cap.position.set(x, 5.4, 5);
      grp.add(cap);
    });
    // lintel arch
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(8, 0.6, 0.8), iron);
    lintel.position.set(0, 5.2, 5);
    grp.add(lintel);

    // papan nama "ASRAMA CEMPAKA" — bersih dari bercak, terbelah dua
    function makeSignHalf(half) {
      // half: -1 = kiri (huruf "ASRAMA "), +1 = kanan ("CEMPAKA")
      const c = document.createElement("canvas");
      c.width = 512; c.height = 256;
      const sctx = c.getContext("2d");
      // logam abu-abu polos
      const bg = sctx.createLinearGradient(0, 0, 0, 256);
      bg.addColorStop(0, "#22232a");
      bg.addColorStop(0.5, "#2c2d34");
      bg.addColorStop(1, "#1a1b21");
      sctx.fillStyle = bg; sctx.fillRect(0, 0, 512, 256);

      // border tipis (hanya sisi yang tidak terbelah)
      sctx.strokeStyle = "rgba(70,72,80,.6)"; sctx.lineWidth = 3;
      sctx.beginPath();
      if (half < 0) {
        sctx.moveTo(8, 10); sctx.lineTo(8, 246);     // kiri
        sctx.moveTo(8, 10); sctx.lineTo(510, 10);    // atas
        sctx.moveTo(8, 246); sctx.lineTo(510, 246);  // bawah
      } else {
        sctx.moveTo(504, 10); sctx.lineTo(504, 246); // kanan
        sctx.moveTo(2, 10); sctx.lineTo(504, 10);    // atas
        sctx.moveTo(2, 246); sctx.lineTo(504, 246);  // bawah
      }
      sctx.stroke();

      // teks — tiap setengah render kata yang sesuai, posisi disesuaikan
      sctx.font = "bold 78px 'Cinzel', 'Times New Roman', serif";
      sctx.textBaseline = "middle";
      sctx.shadowColor = "rgba(0,0,0,.95)"; sctx.shadowBlur = 12;
      sctx.fillStyle = "#8a8a92";
      if (half < 0) {
        // kiri: "ASRAMA" rata kanan, terpotong di tepi kanan
        sctx.textAlign = "right";
        sctx.fillText("ASRAMA", 506, 128);
      } else {
        // kanan: "CEMPAKA" rata kiri, terpotong di tepi kiri
        sctx.textAlign = "left";
        sctx.fillText("CEMPAKA", 6, 128);
      }

      // tepi pecah: tepi yang terbelah dibuat tidak rata (gerigi gelap)
      sctx.shadowBlur = 0;
      sctx.fillStyle = "#0a0b0e";
      sctx.beginPath();
      const x0 = half < 0 ? 512 : 0;
      const dir = half < 0 ? -1 : 1;
      sctx.moveTo(x0, 0);
      let y = 0;
      while (y < 256) {
        const step = 8 + Math.random() * 12;
        const jag = 4 + Math.random() * 18;
        y += step;
        sctx.lineTo(x0 + dir * jag, y);
      }
      sctx.lineTo(x0, 256);
      sctx.closePath();
      sctx.fill();

      // bayangan retakan tepat di sebelahnya (gradient gelap menjorok ke dalam)
      const gx = half < 0 ? 512 - 60 : 0;
      const grd = sctx.createLinearGradient(gx, 0, gx + (half < 0 ? -1 : 1) * 60, 0);
      grd.addColorStop(0, "rgba(0,0,0,.55)");
      grd.addColorStop(1, "rgba(0,0,0,0)");
      sctx.fillStyle = grd;
      sctx.fillRect(half < 0 ? 452 : 0, 0, 60, 256);

      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return new THREE.MeshStandardMaterial({
        color: 0xffffff, map: tex, roughness: 1, metalness: 0.1, side: THREE.DoubleSide
      });
    }

    // dua keping papan dengan celah retak di tengah, sudut miring beda
    const leftMat = makeSignHalf(-1);
    const rightMat = makeSignHalf(+1);
    const halfGeo = new THREE.PlaneGeometry(1.6, 0.8);

    const leftSign = new THREE.Mesh(halfGeo, leftMat);
    leftSign.position.set(-0.85, 4.30, 5.45);
    leftSign.rotation.z = -0.16;         // turun lebih jauh, terbelah
    grp.add(leftSign);

    const rightSign = new THREE.Mesh(halfGeo, rightMat);
    rightSign.position.set(0.84, 4.42, 5.46);
    rightSign.rotation.z = 0.04;         // sebelah kanan miring sedikit ke atas
    grp.add(rightSign);

    // dua rantai gantung — kiri lebih panjang biar kepingnya turun
    const chainM = new THREE.MeshStandardMaterial({ color: 0x12131a, roughness: 0.7, metalness: 0.65 });
    const leftChain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 6), chainM);
    leftChain.position.set(-1.55, 4.78, 5.43);
    leftChain.rotation.z = -0.08;
    grp.add(leftChain);
    const rightChain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6), chainM);
    rightChain.position.set(1.55, 4.95, 5.43);
    rightChain.rotation.z = 0.03;
    grp.add(rightChain);
    // daun gerbang setengah terbuka (jeruji)
    [-1, 1].forEach((side) => {
      const leaf = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4, 6), iron);
        bar.position.set(side * (0.4 + i * 0.45), 2.2, 0);
        leaf.add(bar);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.1), iron);
      top.position.set(side * 1.3, 4.1, 0);
      leaf.add(top);
      leaf.position.set(side * 1.7, 0, 5);
      leaf.rotation.y = side * 0.5; // terbuka ke dalam
      grp.add(leaf);
    });
    scene.add(grp);
  }

  function buildFences() {
    const iron = mat(0x14161a, 0.7, 0.35);
    [-14, 14].forEach((x) => {
      const grp = new THREE.Group();
      for (let z = 5; z > -24; z -= 1.1) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 5), iron);
        bar.position.set(x, 1.3, z);
        grp.add(bar);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 29), iron);
      rail.position.set(x, 2.3, -9.5);
      grp.add(rail);
      scene.add(grp);
    });
  }

  function makeTree(x, z, s) {
    const grp = new THREE.Group();
    const wood = mat(0x0e0c0a, 1, 0);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.32 * s, 5 * s, 6), wood);
    trunk.position.y = 2.5 * s;
    grp.add(trunk);
    for (let i = 0; i < 5; i++) {
      const len = (1.6 + Math.random() * 1.4) * s;
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.12 * s, len, 5), wood);
      br.position.y = (3 + i * 0.5) * s;
      br.rotation.z = (Math.random() - 0.5) * 1.8;
      br.rotation.y = Math.random() * Math.PI;
      br.translateY(len * 0.4);
      grp.add(br);
    }
    grp.position.set(x, 0, z);
    scene.add(grp);
  }

  function buildTrees() {
    const spots = [[-11, 0, 1], [11, -3, 1.2], [-12, -14, 1.1], [12, -16, 0.9], [-8, -20, 1], [9, -9, 0.8]];
    spots.forEach((p) => makeTree(p[0], p[1], p[2]));
  }

  function buildLamp() {
    const metalM = mat(0x1a1c20, 0.6, 0.4);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5, 8), metalM);
    pole.position.set(-5.5, 2.5, 6.5);
    scene.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), metalM);
    head.position.set(-5.5, 5, 6.5);
    scene.add(head);
    lampLight = new THREE.PointLight(0xffae5a, 0.9, 12, 2);
    lampLight.position.set(-5.5, 4.7, 6.5);
    scene.add(lampLight);
  }

  function buildRain() {
    rPos = new Float32Array(RN * 6);
    rVel = new Float32Array(RN);
    for (let i = 0; i < RN; i++) {
      const x = (Math.random() - 0.5) * 60;
      const z = (Math.random() - 0.5) * 60;
      const y = Math.random() * 26;
      const len = RLEN + Math.random() * 0.4;
      const o = i * 6;
      rPos[o] = x; rPos[o + 1] = y; rPos[o + 2] = z;             // atas
      rPos[o + 3] = x + 0.04; rPos[o + 4] = y - len; rPos[o + 5] = z; // bawah (sedikit miring)
      rVel[i] = 22 + Math.random() * 14;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(rPos, 3));
    const m = new THREE.LineBasicMaterial({ color: 0x9fb0c6, transparent: true, opacity: 0.28 });
    rain = new THREE.LineSegments(geo, m);
    rain.frustumCulled = false;
    scene.add(rain);
  }

  function updateRain(dt) {
    for (let i = 0; i < RN; i++) {
      const o = i * 6;
      const dy = rVel[i] * dt;
      rPos[o + 1] -= dy;
      rPos[o + 4] -= dy;
      if (rPos[o + 1] < -2) {
        const top = 24 + Math.random() * 6;
        const len = RLEN + Math.random() * 0.4;
        rPos[o + 1] = top;
        rPos[o + 4] = top - len;
      }
    }
    rain.geometry.attributes.position.needsUpdate = true;
    rain.position.set(camera.position.x, 0, camera.position.z); // selalu mengelilingi pemain
  }

  /* -------- SENTER -------- */
  function toggleFlashlight() {
    flOn = !flOn;
    flashlight.intensity = flOn ? FL_ON : 0;
    if (flStateEl) {
      flStateEl.textContent = flOn ? "NYALA" : "MATI";
      flStateEl.className = flOn ? "on" : "off";
    }
    if (window.GameAudio) { try { window.GameAudio.blip(flOn ? 320 : 160, 0.05, 0.06); } catch (e) {} }
  }

  /* -------- PETIR & GUNTUR -------- */
  function scheduleLightning() {
    clearTimeout(lightningTimer);
    lightningTimer = setTimeout(() => {
      if (active && mode === "outdoor") doLightning();
      scheduleLightning();
    }, (6 + Math.random() * 12) * 1000);
  }
  function doLightning() {
    if (lightningEl) { lightningEl.classList.remove("flash"); void lightningEl.offsetWidth; lightningEl.classList.add("flash"); }
    if (hemi) {
      const base = hemi.intensity;
      hemi.intensity = 1.4;
      setTimeout(() => { if (hemi) hemi.intensity = 0.5; }, 90);
      setTimeout(() => { if (hemi) hemi.intensity = 1.1; }, 180);
      setTimeout(() => { if (hemi) hemi.intensity = base; }, 360);
    }
    // guntur menyusul
    setTimeout(() => { if (window.GameAudio && active) { try { window.GameAudio.boom(); } catch (e) {} } }, 500 + Math.random() * 700);
  }

  /* -------- EVENTS -------- */
  function bindEvents() {
    const startGame = () => {
      // pastikan audio context hidup (gesture pertama bisa di sini saat resume)
      if (window.GameAudio) { try { window.GameAudio.init(); } catch (e) {} }
      if (controls) controls.lock();
    };
    if (startEl) startEl.addEventListener("click", startGame);

    controls.addEventListener("lock", () => {
      active = true;
      hasEverLocked = true;
      paused = false;
      clearKeys();   // mulai/lanjut main tanpa ada tombol "nyangkut"
      if (startEl) startEl.classList.add("hidden");
      if (hudEl) hudEl.classList.remove("hidden");
      hidePauseMenu();
      // putar musik sesuai mode terakhir (resume bisa langsung di indoor -> jangan mainkan musik outdoor)
      if (window.GameAudio) {
        try { if (mode === "outdoor") window.GameAudio.outdoorMusic(); } catch (e) {}
      }
      startAutosave();
      persistSave();
    });
    controls.addEventListener("unlock", () => {
      active = false;
      clearKeys();   // berhenti bergerak begitu pointer lock lepas (ESC / pindah app)
      closeInventory();   // jangan biarkan tas menempel di atas menu pause
      if (hudEl) hudEl.classList.add("hidden");
      if (hasEverLocked) {
        paused = true;
        showPauseMenu();
      } else {
        if (startEl) startEl.classList.remove("hidden");
      }
    });

    document.addEventListener("keydown", (e) => {
      keys[e.code] = true;
      if (active && !paused && !invOpen && e.code === "KeyE") {
        const hit = getNearbyInteractable();
        if (hit) {
          if (hit.kind === "key") pickupKey();
          else if (hit.kind === "roofkey") pickupRoofKey();
          else if (hit.kind === "roofgate") tryRoofDoor();
          else if (hit.kind === "door") tryDoor();
          else if (hit.kind === "roomdoor") toggleRoomDoor(hit.door);
          else if (hit.kind === "exitdoor") exitMainDoor();
        }
      }
      // lompat
      if (active && !paused && !invOpen && e.code === "Space") {
        e.preventDefault();
        if (grounded && stance !== "prone") {
          if (stance === "crouch") stance = "stand";
          jumpVel = JUMP_V;
          if (window.GameAudio) { try { window.GameAudio.jump(); } catch (e) {} }
        }
      }
      // Ctrl: tap sekali = jongkok, tap dua kali = tiarap
      if (active && !paused && (e.code === "ControlLeft" || e.code === "ControlRight")) {
        if (!e.repeat && !ctrlDown) {
          ctrlDown = true;
          const now = performance.now();
          if (now - lastCtrlTap < DOUBLE_TAP_MS) {
            stance = "prone";                                            // tap 2x -> tiarap
            lastCtrlTap = 0;
          } else {
            stance = (stance === "stand") ? "crouch" : "stand";          // tap 1x -> toggle jongkok / bangun
            lastCtrlTap = now;
          }
        }
      }
      if ((active || invOpen) && !paused && e.code === "Tab") {
        e.preventDefault();
        toggleInventory();
      }
    });
    document.addEventListener("keyup", (e) => {
      keys[e.code] = false;
      if (e.code === "ControlLeft" || e.code === "ControlRight") {
        ctrlDown = false;
      }
    });

    // klik kanan: senter (cegah menu konteks)
    document.addEventListener("contextmenu", (e) => { if (active) e.preventDefault(); });
    document.addEventListener("mousedown", (e) => {
      if (active && e.button === 2) { e.preventDefault(); toggleFlashlight(); }
    });

    window.addEventListener("resize", onResize);

    // Window kehilangan fokus / tab disembunyikan (pindah aplikasi, Alt+Tab,
    // buka YouTube, dll): bersihkan tombol agar pemain tidak jalan sendiri saat kembali.
    window.addEventListener("blur", clearKeys);
    document.addEventListener("visibilitychange", () => { if (document.hidden) clearKeys(); });
  }

  function onResize() {
    if (!renderer) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  // Reset semua tombol yang sedang ditekan. Dipanggil saat game pause / window
  // kehilangan fokus / tab disembunyikan supaya pemain tidak "berjalan sendiri"
  // ketika keyup tidak sempat terkirim (mis. ESC atau pindah aplikasi).
  function clearKeys() {
    for (const k in keys) keys[k] = false;
    ctrlDown = false;
  }

  /* -------- MOVEMENT + LOOP -------- */
  function move(dt) {
    const f = (keys["KeyW"] || keys["ArrowUp"] ? 1 : 0) - (keys["KeyS"] || keys["ArrowDown"] ? 1 : 0);
    const r = (keys["KeyD"] || keys["ArrowRight"] ? 1 : 0) - (keys["KeyA"] || keys["ArrowLeft"] ? 1 : 0);
    const moving = !!(f || r);
    const wantRun = (keys["ShiftLeft"] || keys["ShiftRight"]) && moving && stance === "stand";
    const running = wantRun && stamina > 0 && !exhausted;

    // ---- stamina ----
    if (running) {
      stamina = Math.max(0, stamina - STA_DRAIN * dt);
      if (stamina <= 0) exhausted = true;          // kehabisan -> nggak bisa lari sebentar
    } else {
      stamina = Math.min(STA_MAX, stamina + STA_REGEN * dt);
      if (exhausted && stamina >= STA_RECOVER) exhausted = false;
    }
    updateStamina();

    let speed = running ? RUN : WALK;
    if (stance === "crouch") speed = WALK * 0.5;
    else if (stance === "prone") speed = WALK * 0.32;
    if (f) controls.moveForward(f * speed * dt);
    if (r) controls.moveRight(r * speed * dt);

    // suara langkah kaki sesuai irama
    if (moving) {
      stepAcc += dt;
      const iv = running ? 0.32 : 0.52;
      if (stepAcc >= iv) { stepAcc = 0; if (window.GameAudio) { try { window.GameAudio.footstep(running ? 0.7 : 0.5); } catch (e) {} } }
    } else { stepAcc = 0.45; }

    const p = camera.position;
    let groundY = 0;
    if (mode === "indoor") {
      resolveIndoorCollision(p);
      groundY = computeIndoorGround(p);
    } else {
      // batas area (nggak bisa nembus pagar/gedung)
      p.x = clamp(p.x, -13, 13);
      p.z = clamp(p.z, -20.5, 15);
      groundY = 0;
    }

    // tinggi mata mengikuti stance (berdiri/jongkok/tiarap) + transisi halus
    const targetEye = stance === "prone" ? PRONE_H : stance === "crouch" ? CROUCH_H : STAND_H;
    eyeH += (targetEye - eyeH) * Math.min(1, dt * 10);

    // --- gravitasi terpadu: lompat, naik/turun tangga, dan JATUH ke lubang tangga ---
    // groundY = permukaan topang (sadar lubang). Kalau kaki di atas topang -> jatuh;
    // kalau menyentuh/di bawah topang -> mendarat & nempel (termasuk naik anak tangga).
    jumpVel -= GRAV * dt;
    feetY += jumpVel * dt;
    if (feetY <= groundY) { feetY = groundY; jumpVel = 0; grounded = true; }
    else { grounded = false; }

    // head-bob hanya saat jalan di tanah & tidak tiarap
    let bob = 0;
    if (moving && grounded && stance !== "prone") {
      bobPhase += dt * (running ? 13 : 9);
      bob = Math.sin(bobPhase) * (running ? 0.06 : 0.04);
    }
    p.y = feetY + eyeH + bob;

    // prompt interaksi (E)
    const hit = getNearbyInteractable();
    if (hit) showPrompt(hit.label); else hidePrompt();
  }

  function updateStamina() {
    if (!staminaFill) return;
    staminaFill.style.width = stamina + "%";
    const low = exhausted || stamina < STA_RECOVER;
    staminaFill.classList.toggle("low", low);
  }

  // animasi senter: bob saat jalan, sway saat nengok, nafas saat diam
  function updateViewmodel(dt) {
    if (!viewmodel) return;
    vmTime += dt;
    const moving = active && (keys["KeyW"] || keys["KeyS"] || keys["KeyA"] || keys["KeyD"] ||
      keys["ArrowUp"] || keys["ArrowDown"] || keys["ArrowLeft"] || keys["ArrowRight"]);
    const running = moving && (keys["ShiftLeft"] || keys["ShiftRight"]) && stamina > 0 && !exhausted;

    // sway dari pergerakan mouse (lag senter)
    let dyaw = camera.rotation.y - prevYaw;
    let dpitch = camera.rotation.x - prevPitch;
    prevYaw = camera.rotation.y; prevPitch = camera.rotation.x;
    if (dyaw > Math.PI) dyaw -= 2 * Math.PI; else if (dyaw < -Math.PI) dyaw += 2 * Math.PI;
    const tgtX = clamp(-dyaw * 3.5, -0.07, 0.07);
    const tgtY = clamp(dpitch * 3.5, -0.06, 0.06);
    swayX += (tgtX - swayX) * Math.min(1, dt * 9);
    swayY += (tgtY - swayY) * Math.min(1, dt * 9);

    // bob + nafas
    const bobAmt = moving ? (running ? 0.024 : 0.015) : 0;
    const bobX = Math.cos(bobPhase) * bobAmt * 0.6;
    const bobY = Math.abs(Math.sin(bobPhase)) * bobAmt;
    const breathe = Math.sin(vmTime * 1.5) * 0.005;

    viewmodel.position.x = 0.28 + swayX + bobX;
    viewmodel.position.y = -0.26 + swayY + bobY + breathe;
    viewmodel.position.z = -0.55;
    viewmodel.rotation.z = -0.04 + swayX * 0.7;
    viewmodel.rotation.x = 0.05 + swayY * 0.6 + breathe * 0.5;
  }

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (active && !invOpen) move(dt);   // tas terbuka = gerakan ikut beku (konsisten dgn lompat/jongkok/E)
    if (mode === "outdoor") updateRain(dt);
    updateViewmodel(dt);
    updateKeyAnim(dt);

    // kedip senter & lensa
    if (flOn) {
      flashlight.intensity = FL_ON * (0.94 + Math.random() * 0.12);
      if (lensMat) lensMat.color.setHex(0xfff0c0);
    } else if (lensMat) { lensMat.color.setHex(0x0e0e0e); }

    if (mode === "outdoor") {
      if (lampLight) lampLight.intensity = 0.85 + Math.random() * 0.35 - (Math.random() < 0.03 ? 0.7 : 0);
    } else {
      flickerIndoorLights();
      updateDoors(dt);
      updateRoofDoor(dt);
      // gerakkan hujan di jendela kamar (texture tileable, satu shared)
      if (_winRainTex) { _winRainTex.offset.y -= dt * 1.6; _winRainTex.offset.x += dt * 0.22; }
      // hujan asli (particle) tampak khusus di atap (lt4 — terbuka ke langit)
      const onRoof = currentFloor === FLOORS - 1;
      if (rain) rain.visible = onRoof;
      if (onRoof) updateRain(dt);
    }

    renderer.render(scene, camera);
  }

  /* -------- VEGETASI: SEMAK, RUMPUT LIAR, IVY -------- */
  function buildVegetation() {
    // material daun: dua varian (hijau gelap & hijau keruh) biar tidak monoton
    const leafA = new THREE.MeshStandardMaterial({ color: 0x1d3320, roughness: 0.95, metalness: 0 });
    const leafB = new THREE.MeshStandardMaterial({ color: 0x2a3a26, roughness: 0.95, metalness: 0 });
    const leafC = new THREE.MeshStandardMaterial({ color: 0x12241a, roughness: 1, metalness: 0 });
    const dryBrown = new THREE.MeshStandardMaterial({ color: 0x352a18, roughness: 1, metalness: 0 });

    // -- semak: gabungan sphere kecil yang dimampatkan kayak bola berbulu --
    function makeBush(x, z, scale, mat) {
      const grp = new THREE.Group();
      const lumps = 4 + Math.floor(Math.random() * 4);
      for (let i = 0; i < lumps; i++) {
        const r = (0.32 + Math.random() * 0.22) * scale;
        const lump = new THREE.Mesh(new THREE.SphereGeometry(r, 7, 6), mat);
        lump.position.set(
          (Math.random() - 0.5) * 0.7 * scale,
          r * 0.55 + Math.random() * 0.1 * scale,
          (Math.random() - 0.5) * 0.7 * scale
        );
        lump.scale.y = 0.75;
        grp.add(lump);
      }
      grp.position.set(x, 0, z);
      grp.rotation.y = Math.random() * Math.PI * 2;
      scene.add(grp);
    }

    // -- rumput liar / ilalang: bilah-bilah tipis berdiri acak --
    function makeGrassPatch(x, z, count, spread) {
      const grp = new THREE.Group();
      for (let i = 0; i < count; i++) {
        const h = 0.35 + Math.random() * 0.4;
        const w = 0.04 + Math.random() * 0.03;
        const blade = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          Math.random() < 0.7 ? leafA : dryBrown
        );
        blade.position.set(
          (Math.random() - 0.5) * spread,
          h / 2 + 0.02,
          (Math.random() - 0.5) * spread
        );
        blade.rotation.y = Math.random() * Math.PI;
        // tilt sedikit biar nggak kaku berdiri tegak
        blade.rotation.z = (Math.random() - 0.5) * 0.3;
        blade.material.side = THREE.DoubleSide;
        grp.add(blade);
      }
      grp.position.set(x, 0, z);
      scene.add(grp);
    }

    // -- ivy: lembaran panjang yang nempel di tembok / pagar --
    function makeIvy(x, y, z, w, h, rotY) {
      const tex = makeNoiseTexture({
        base: "#1a2818", blotches: 70, blotchSize: 18, blotchColor: "rgba(8,16,8,A)", blotchAlpha: 0.55,
        streaks: 18, streakColor: "rgba(40,72,32,A)", grain: 10, repeat: 1
      });
      const m = new THREE.MeshStandardMaterial({
        color: 0xffffff, map: tex, transparent: true, opacity: 0.95,
        roughness: 1, metalness: 0, side: THREE.DoubleSide
      });
      const ivy = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      ivy.position.set(x, y, z);
      ivy.rotation.y = rotY;
      scene.add(ivy);
    }

    // -- ranting kering / log kayu jatuh --
    function makeLog(x, z, len, rotY) {
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, len, 8),
        dryBrown
      );
      log.rotation.z = Math.PI / 2;
      log.rotation.y = rotY;
      log.position.set(x, 0.1, z);
      scene.add(log);
    }

    // ===== penempatan =====
    // semak di sepanjang pagar dan depan gedung (hindari jalur tengah)
    const bushSpots = [
      [-11.5, -2, 1.0], [-12, -8, 0.9], [-11, -16, 1.1], [-10, -19, 0.85],
      [11.5, -1, 1.0], [12, -7, 1.0], [11, -13, 0.95], [10.5, -18, 0.9],
      [-7, -19.5, 0.8], [7, -19.7, 0.85], [-3, -19.2, 0.7], [3, -19.4, 0.75],
      [-9, 4, 0.95], [9, 5, 1.0], [-12, 8, 0.8], [11, 10, 0.85],
    ];
    bushSpots.forEach((s) => {
      const [x, z, sc] = s;
      makeBush(x, z, sc * (0.95 + Math.random() * 0.2),
        [leafA, leafB, leafC][Math.floor(Math.random() * 3)]);
    });

    // rumput liar tersebar di halaman
    for (let i = 0; i < 22; i++) {
      const x = (Math.random() - 0.5) * 24;
      const z = -10 + (Math.random() - 0.5) * 26;
      // hindari jalur tengah (lebar 4) biar pemain tetap punya path bersih
      if (Math.abs(x) < 2.6 && z > -19 && z < 13) continue;
      makeGrassPatch(x, z, 6 + Math.floor(Math.random() * 6), 1.2);
    }

    // rumput liar nempel di kaki gedung (banyak, biar gedungnya kerasa abandoned)
    for (let i = 0; i < 16; i++) {
      const x = -14 + Math.random() * 28;
      const z = -27 + Math.random() * 4;
      makeGrassPatch(x, z, 5 + Math.floor(Math.random() * 5), 1.0);
    }

    // ivy menjalar di tembok gedung (dinding depan, z ~ -27.4, building y 0..14)
    const ivySpots = [
      { x: -10, y: 5, w: 3, h: 8 }, { x: -6, y: 3.5, w: 2.2, h: 5 },
      { x:   4, y: 6, w: 2.6, h: 7 }, { x:  9, y: 4.5, w: 3.4, h: 6.5 },
      { x:  12, y: 8, w: 2.4, h: 7.5 }, { x: -12, y: 9, w: 2.6, h: 5 },
    ];
    ivySpots.forEach((s) => makeIvy(s.x, s.y, -27.35, s.w, s.h, 0));

    // ivy di tiang gerbang
    makeIvy(-12, 2, 12, 0.6, 4, Math.PI / 2);
    makeIvy(12, 2, 12, 0.6, 4, Math.PI / 2);

    // beberapa ranting kering di halaman
    const logSpots = [
      [-7, -3, 1.4, 0.5], [8, -8, 1.1, 1.2], [-4, -17, 1.3, 2.0],
      [6, -15, 1.0, 0.8], [-9, 6, 1.2, 1.5],
    ];
    logSpots.forEach((s) => makeLog(s[0], s[1], s[2], s[3]));

    // tanaman tinggi (rumput gajah / alang-alang panjang) di beberapa sudut
    for (let i = 0; i < 8; i++) {
      const x = (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 3);
      const z = -16 + Math.random() * 25;
      makeGrassPatch(x, z, 12, 1.8);
    }
  }

  /* -------- KEY 3D + INTERAKSI + INVENTORY -------- */
  function buildKey() {
    // titik-titik sembunyi: deket pohon, di balik semak, di bawah lampu, sudut pagar
    const spots = [
      { x: -10.8, z: 1.2 },
      { x:  11.4, z: -3 },
      { x: -8.5,  z: -14 },
      { x:  10.5, z: 7 },
      { x: -6,    z: 10 },
      { x:  7.5,  z: -17 },
      { x: -11,   z: -10 },
      { x:  4,    z: -19 },     // dekat tangga pintu
      { x: -3.5,  z: 11 },      // dekat gerbang tengah-kiri
      { x:  11.5, z: 9.5 },     // dekat tiang gerbang kanan
      { x:  -1,   z: -18.5 },   // dekat tembok depan
    ];
    keyPos = spots[Math.floor(Math.random() * spots.length)];

    const grp = new THREE.Group();
    // kuningan berkarat — gelap, kusam, sedikit oksidasi hijau
    const dullBrass = new THREE.MeshStandardMaterial({
      color: 0x5a4a26, roughness: 0.85, metalness: 0.55,
      emissive: 0x000000, emissiveIntensity: 0
    });
    const head = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 10, 22), dullBrass);
    head.rotation.x = Math.PI / 2;
    grp.add(head);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 10), dullBrass);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.set(0.16, 0, 0);
    grp.add(shaft);
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.048, 0.028), dullBrass);
    tooth.position.set(0.255, -0.035, 0);
    grp.add(tooth);

    // posisi nyaris di tanah, sedikit miring biar terkesan dijatuhkan
    grp.position.set(keyPos.x, 0.08, keyPos.z);
    grp.rotation.set(0.4, Math.random() * Math.PI * 2, 0.2);
    keyMesh = grp;
    scene.add(grp);
    // catatan: nggak ada point-light dan nggak ada animasi terbang/berputar -> bener-bener harus dicari
  }

  function showPrompt(text) {
    if (!promptEl) return;
    promptEl.classList.remove("hidden");
    const t = promptEl.querySelector(".ip-text");
    if (t) t.textContent = text;
  }
  function hidePrompt() { if (promptEl) promptEl.classList.add("hidden"); }

  function toast(msg, color) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    if (color) toastEl.style.color = color; else toastEl.style.color = "";
    toastEl.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  function hasKey() { return inventory.some(it => it.id === "key"); }

  function pickupKey() {
    if (!keyMesh) return;
    scene.remove(keyMesh);
    if (keyLight) { scene.remove(keyLight); keyLight = null; }
    keyMesh = null;
    inventory.push({ id: "key", name: "Kunci Pintu Utama", icon: "🗝️" });
    if (window.GameAudio) { try { window.GameAudio.keyPickup(); } catch (e) {} }
    toast("Kunci diambil — buka tas (TAB) untuk lihat", "#ffe9b0");
    persistSave();
    if (objEl) {
      objEl.dataset.done = "0";
      objEl.textContent = "Buka pintu masuk gedung (tekan E).";
      objEl.style.color = "#cfc6b8";
    }
  }

  function tryDoor() {
    if (doorOpened) return;
    if (hasKey()) {
      doorOpened = true;
      // kunci TIDAK dikonsumsi — tetap di tas untuk keluar/masuk gedung
      if (window.GameAudio) { try { window.GameAudio.doorOpen(); } catch (e) {} }
      toast("Pintu terbuka... kau melangkah masuk.", "#d8e0e8");
      if (objEl) {
        objEl.dataset.done = "0";
        objEl.textContent = "Masuk ke dalam...";
        objEl.style.color = "#cfc6b8";
      }
      setTimeout(enterBuilding, 850);
      persistSave();
    } else {
      if (window.GameAudio) { try { window.GameAudio.doorLocked(); } catch (e) {} }
      toast("Pintu terkunci. Cari kuncinya dulu.", "#d8323b");
    }
  }

  /* -------- KUNCI ATAP (kamar 13 / Maya) + PINTU TERKUNCI KE LT4 -------- */
  function hasRoofKey() { return inventory.some((it) => it.id === "roofkey"); }

  function buildRoofKey() {
    const g = floorGroups[2];
    if (!g) return;
    if (roofKeyMesh) { try { g.remove(roofKeyMesh); } catch (e) {} roofKeyMesh = null; }
    if (roofKeyLight) { try { g.remove(roofKeyLight); } catch (e) {} roofKeyLight = null; }
    const grp = new THREE.Group();
    const brass = new THREE.MeshStandardMaterial({ color: 0x6a5526, roughness: 0.7, metalness: 0.6, emissive: 0x2a1f08, emissiveIntensity: 0.5 });
    const head = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 10, 22), brass); head.rotation.x = Math.PI / 2; grp.add(head);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 10), brass); shaft.rotation.z = Math.PI / 2; shaft.position.set(0.16, 0, 0); grp.add(shaft);
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.048, 0.028), brass); tooth.position.set(0.255, -0.035, 0); grp.add(tooth);
    grp.position.set(MAYA_ROOM_X, 0.12, MAYA_ROOM_Z);
    grp.rotation.set(0.35, 0.6, 0.15);
    g.add(grp); roofKeyMesh = grp;
    const lt = new THREE.PointLight(0xffd98a, 0.55, 4, 2); lt.position.set(MAYA_ROOM_X, 0.9, MAYA_ROOM_Z); g.add(lt); roofKeyLight = lt;
    roofKeyPos = { x: MAYA_ROOM_X, z: MAYA_ROOM_Z };
  }

  function pickupRoofKey() {
    if (!roofKeyMesh) return;
    const g = floorGroups[2];
    if (g) { try { g.remove(roofKeyMesh); if (roofKeyLight) g.remove(roofKeyLight); } catch (e) {} }
    roofKeyMesh = null; roofKeyLight = null;
    inventory.push({ id: "roofkey", name: "Kunci Atap — Kamar 313 (Maya)", icon: "🔑" });
    if (window.GameAudio) { try { window.GameAudio.keyPickup(); } catch (e) {} }
    toast("Kunci kamar 313 (Maya) diambil — buka pintu ke atap.", "#ffe9b0");
    if (objEl) { objEl.dataset.done = "0"; objEl.textContent = "Naik ke atap, buka ruangan terkunci di sana."; objEl.style.color = "#cfc6b8"; }
    persistSave();
  }

  function buildRoofGate() {
    const g = floorGroups[3];           // pintu di kepala tangga ATAP (lt4)
    if (!g) return;
    if (roofGateMesh) { try { g.remove(roofGateMesh); } catch (e) {} roofGateMesh = null; }
    const IMx = interiorMaterials();
    // engsel di tepi BARAT bukaan (x ≈ 0.4); daun mengayun buka/tutup
    const pivot = new THREE.Group();
    pivot.position.set(0.4, 0, ROOFGATE_Z);
    const ph = 2.3, pw = 1.6;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(pw * 0.98, ph, 0.08), IMx.doorM);
    panel.position.set(pw / 2, ph / 2, 0);    // daun memanjang ke +x dari engsel
    pivot.add(panel);
    [0.09, -0.09].forEach((kz) => {                 // gagang di kedua sisi
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), IMx.metal);
      knob.position.set(pw - 0.16, ph / 2, kz); pivot.add(knob);
    });
    g.add(pivot); roofGateMesh = pivot;
    relockRoofGate();
  }
  function setRoofDoorCollision(present) {
    if (!floorAABBs[3]) return;
    if (!roofGateAABB) roofGateAABB = { minX: ROOFGATE_X - 0.85, maxX: ROOFGATE_X + 0.85, minZ: ROOFGATE_Z - 0.12, maxZ: ROOFGATE_Z + 0.12 };
    const i = floorAABBs[3].indexOf(roofGateAABB);
    if (present && i === -1) floorAABBs[3].push(roofGateAABB);
    else if (!present && i !== -1) floorAABBs[3].splice(i, 1);
  }
  // kondisi awal / reset: terkunci & tertutup
  function relockRoofGate() {
    roofDoorLocked = true; roofDoorOpen = false;
    roofDoorAngle = 0; roofDoorTarget = 0;
    if (roofGateMesh) roofGateMesh.rotation.y = 0;
    setRoofDoorCollision(true);
  }
  // pulihkan state pintu atap dari snapshot
  function applyRoofDoorState(locked, open) {
    roofDoorLocked = locked; roofDoorOpen = open;
    roofDoorAngle = roofDoorTarget = open ? Math.PI / 2 : 0;
    if (roofGateMesh) roofGateMesh.rotation.y = roofDoorAngle;
    setRoofDoorCollision(!open);
  }
  function updateRoofDoor(dt) {
    if (!roofGateMesh) return;
    if (Math.abs(roofDoorAngle - roofDoorTarget) > 0.002) {
      roofDoorAngle += (roofDoorTarget - roofDoorAngle) * Math.min(1, dt * 7);
      roofGateMesh.rotation.y = roofDoorAngle;
    }
  }
  function tryRoofDoor() {
    // pertama kali WAJIB pakai kunci; setelah kebuka kuncinya, bebas buka/tutup
    if (roofDoorLocked) {
      if (!hasRoofKey()) {
        if (window.GameAudio) { try { window.GameAudio.doorLocked(); } catch (e) {} }
        toast("Terkunci. Kuncinya ada di kamar 313 (Maya), lantai 3.", "#d8323b");
        return;
      }
      roofDoorLocked = false;   // kunci tetap di tas
      toast("Kunci pas — pintu atap tidak terkunci lagi.", "#ffe9b0");
    }
    roofDoorOpen = !roofDoorOpen;
    roofDoorTarget = roofDoorOpen ? Math.PI / 2 : 0;
    setRoofDoorCollision(!roofDoorOpen);
    if (window.GameAudio) { try { window.GameAudio.doorOpen(); } catch (e) {} }
    if (objEl && roofDoorOpen) { objEl.dataset.done = "0"; objEl.textContent = "Melangkah keluar ke atap."; objEl.style.color = "#cfc6b8"; }
    persistSave();
  }

  function makeDoorPlateTexture(text) {
    const c = document.createElement("canvas"); c.width = 256; c.height = 256;
    const x = c.getContext("2d");
    x.fillStyle = "#2a2018"; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = "rgba(180,150,95,.6)"; x.lineWidth = 8; x.strokeRect(14, 14, 228, 228);
    x.fillStyle = "#e6cd92"; x.font = "bold 132px 'Cinzel','Times New Roman',serif";
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, 128, 140);
    const tex = new THREE.CanvasTexture(c); tex.needsUpdate = true; return tex;
  }
  function buildMayaRoomPlate() {
    const g = floorGroups[2]; if (!g) return;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: makeDoorPlateTexture("13"), roughness: 0.7, metalness: 0.2, emissive: 0x3a2c12, emissiveIntensity: 0.4, side: THREE.DoubleSide });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), m);
    plate.position.set(CORR_HW + 0.02, 1.85, MAYA_ROOM_Z + 0.9);   // dinding depan kamar, samping pintu, menghadap koridor
    plate.rotation.y = -Math.PI / 2;
    g.add(plate);
  }

  // jarak ke key / pintu, untuk munculin prompt + tangkep E
  function getNearbyInteractable() {
    const p = camera.position;
    if (mode === "indoor") {
      // kunci atap di kamar 13 (Maya), lantai 3 (f=2)
      if (roofKeyMesh && currentFloor === 2 && roofKeyPos) {
        const dx = p.x - roofKeyPos.x, dz = p.z - roofKeyPos.z;
        if (dx * dx + dz * dz < 1.9 * 1.9) return { kind: "roofkey", label: "Ambil kunci atap (E)" };
      }
      // pintu kepala tangga di ATAP (lt4) — terkunci dulu, lalu bisa buka/tutup
      if (currentFloor === 3) {
        const dx = p.x - ROOFGATE_X, dz = p.z - ROOFGATE_Z;
        if (dx * dx + dz * dz < 2.4 * 2.4) {
          let label;
          if (roofDoorLocked) label = hasRoofKey() ? "Buka kunci pintu atap (E)" : "Terkunci — butuh kunci kamar 313 (Maya)";
          else label = roofDoorOpen ? "Tutup pintu (E)" : "Buka pintu (E)";
          return { kind: "roofgate", label };
        }
      }
      // pintu utama (teras tengah, lantai 1) — keluar gedung
      if (currentFloor === 0 && mainDoorPos) {
        const mx = p.x - mainDoorPos.x, mz = p.z - mainDoorPos.z;
        if (mx * mx + mz * mz < 2.6 * 2.6) return { kind: "exitdoor", label: "Keluar gedung (E)" };
      }
      // pintu kamar terdekat (radius 1.8m)
      let best = null, bestD = 1.8 * 1.8;
      for (const d of doors) {
        if (d.floor !== currentFloor) continue;
        const dx = p.x - d.x, dz = p.z - d.z;
        const dd = dx * dx + dz * dz;
        if (dd < bestD) { bestD = dd; best = d; }
      }
      if (best) return { kind: "roomdoor", door: best, label: (best.open ? "Tutup " : "Buka ") + (best.cabinet ? "lemari (E)" : "pintu (E)") };
      return null;
    }
    if (keyMesh) {
      const dx = p.x - keyPos.x, dz = p.z - keyPos.z;
      if (dx * dx + dz * dz < 2.2 * 2.2) return { kind: "key", label: "Ambil kunci" };
    }
    // pintu di (0, _, -27.4). Pemain dibatasi z >= -20.5, jadi efektif jarak ~7.
    if (p.z < -16) {
      const dx = p.x, dz = p.z - (-20.5);
      if (Math.abs(dx) < 3.5 && dz < 2) {
        return { kind: "door", label: doorOpened ? "Pintu sudah terbuka" : (hasKey() ? "Buka pintu" : "Coba buka pintu") };
      }
    }
    return null;
  }

  function updateKeyAnim(dt) {
    // kunci sekarang diam di tanah — tidak melayang, tidak bersinar
  }

  function refreshInventoryUI() {
    const grid = el("inv-grid"); if (!grid) return;
    grid.innerHTML = "";
    const SLOTS = 8;
    for (let i = 0; i < SLOTS; i++) {
      const slot = document.createElement("div");
      slot.className = "inv-slot" + (inventory[i] ? "" : " empty");
      if (inventory[i]) {
        slot.innerHTML = `<div class="inv-icon">${inventory[i].icon}</div><div class="inv-name">${inventory[i].name}</div>`;
      } else {
        slot.innerHTML = `<div class="inv-icon">·</div><div class="inv-name">kosong</div>`;
      }
      grid.appendChild(slot);
    }
  }

  function toggleInventory() {
    const inv = el("inventory"); if (!inv) return;
    invOpen = !invOpen;
    if (invOpen) { refreshInventoryUI(); inv.classList.remove("hidden"); }
    else { inv.classList.add("hidden"); }
  }
  // Tutup paksa tas (dipakai saat pause / keluar ke menu) supaya overlay tidak
  // tertinggal menempel di layar dan state invOpen tidak desync.
  function closeInventory() {
    invOpen = false;
    const inv = el("inventory");
    if (inv) inv.classList.add("hidden");
  }

  /* -------- PAUSE MENU + SETTINGS -------- */
  const SETTINGS_KEY = "penunggu_settings";
  const defaultSettings = { hudScale: 1.0, sensitivity: 1.0, soundOn: true };
  let settings = loadSettings();

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return Object.assign({}, defaultSettings);
      return Object.assign({}, defaultSettings, JSON.parse(raw));
    } catch (e) { return Object.assign({}, defaultSettings); }
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
  }

  function applyHudScale() {
    if (hudEl) hudEl.style.setProperty("--hud-scale", String(settings.hudScale));
  }
  function applySensitivity() {
    if (controls) controls.pointerSpeed = settings.sensitivity;
  }
  function applySound() {
    if (!window.GameAudio) return;
    const muted = window.GameAudio.isMuted();
    if (muted && settings.soundOn) window.GameAudio.toggleMute();
    else if (!muted && !settings.soundOn) window.GameAudio.toggleMute();
  }

  function showPauseMenu() {
    bindPauseMenu();
    const pm = el("pause-menu");
    const main = el("pm-main");
    const set = el("pm-settings-panel");
    if (pm) pm.classList.remove("hidden");
    if (main) main.classList.remove("hidden");
    if (set) set.classList.add("hidden");
  }
  function hidePauseMenu() {
    const pm = el("pause-menu");
    if (pm) pm.classList.add("hidden");
  }

  function bindPauseMenu() {
    if (pauseBound) { syncSettingsUI(); return; }
    pauseBound = true;

    const resume = el("pm-resume");
    const openSet = el("pm-settings");
    const quit = el("pm-quit");
    const back = el("pm-back");
    const hudS = el("set-hud");
    const sensS = el("set-sens");
    const musicBtn = el("set-music");
    const main = el("pm-main");
    const setPanel = el("pm-settings-panel");

    if (resume) resume.addEventListener("click", () => {
      if (controls) controls.lock();
    });

    if (openSet) openSet.addEventListener("click", () => {
      if (main) main.classList.add("hidden");
      if (setPanel) setPanel.classList.remove("hidden");
      syncSettingsUI();
    });
    if (back) back.addEventListener("click", () => {
      if (setPanel) setPanel.classList.add("hidden");
      if (main) main.classList.remove("hidden");
    });

    if (quit) quit.addEventListener("click", () => {
      // kembali ke menu utama
      paused = false;
      hasEverLocked = false;
      closeInventory();
      hidePauseMenu();
      const gp = el("gameplay");
      if (gp) gp.classList.add("hidden");
      if (window.GameAudio) { try { window.GameAudio.stopOutdoorMusic(400); } catch (e) {} }
      const menu = document.getElementById("menu");
      if (menu) menu.classList.remove("hidden");
    });

    if (hudS) hudS.addEventListener("input", () => {
      settings.hudScale = parseFloat(hudS.value);
      el("set-hud-val").textContent = Math.round(settings.hudScale * 100) + "%";
      applyHudScale(); saveSettings();
    });
    if (sensS) sensS.addEventListener("input", () => {
      settings.sensitivity = parseFloat(sensS.value);
      el("set-sens-val").textContent = settings.sensitivity.toFixed(2) + "x";
      applySensitivity(); saveSettings();
    });
    if (musicBtn) musicBtn.addEventListener("click", () => {
      settings.soundOn = !settings.soundOn;
      applySound(); saveSettings(); syncSettingsUI();
    });

    syncSettingsUI();
  }

  function syncSettingsUI() {
    const hudS = el("set-hud"), sensS = el("set-sens"), musicBtn = el("set-music");
    if (hudS) { hudS.value = settings.hudScale; el("set-hud-val").textContent = Math.round(settings.hudScale * 100) + "%"; }
    if (sensS) { sensS.value = settings.sensitivity; el("set-sens-val").textContent = settings.sensitivity.toFixed(2) + "x"; }
    if (musicBtn) {
      musicBtn.textContent = settings.soundOn ? "NYALA" : "MATI";
      musicBtn.classList.toggle("off", !settings.soundOn);
    }
  }

  // ESC saat sedang di pause menu => lanjut (klik tombol Lanjutkan)
  document.addEventListener("keydown", (e) => {
    if (e.code === "Escape" && paused) {
      e.preventDefault();
      if (controls) controls.lock();
    }
  });

  function applyAllSettings() { applyHudScale(); applySensitivity(); applySound(); }

  function startWithSettings(opts) {
    start(opts);
    setTimeout(applyAllSettings, 50);
  }

  /* ============================================================
   *  INTERIOR — Asrama Cempaka (3 lantai, 26 kamar / lantai)
   *  Koridor memanjang sumbu Z, kamar kiri & kanan, tangga di
   *  kedua ujung. Collision tembok pakai AABB (XZ).
   * ============================================================ */
  const N_SLOTS = 14;               // 14 slot: 13 kamar/sisi + 1 slot tengah (teras pintu utama)
  const CENTER_SLOT = 6;            // slot tengah = teras pintu utama (lantai 1)
  const ROOM_W = 5.0;               // lebar kamar (sepanjang koridor / sumbu z)
  const ROOM_D = 6.0;               // kedalaman kamar (sumbu x)
  const CORR_HW = 1.9;              // setengah lebar koridor
  const WALL_T = 0.16;              // tebal tembok
  const DOOR_W = 1.25;              // lebar bukaan pintu kamar
  const ROOMS_Z0 = -1.0;            // tepi kamar pertama (selatan)
  const CORR_ZMIN = ROOMS_Z0 - N_SLOTS * ROOM_W;      // -71
  const SOUTH_Z = 6.0;              // dinding selatan
  const NORTH_Z = CORR_ZMIN - 6.0;  // -77 (ujung utara, landing tangga)
  const FOOT_X = CORR_HW + ROOM_D;  // 7.9 — setengah lebar gedung
  const BAY_OUT = FOOT_X + 4.0;     // ujung depan teras (mencorong 4m)
  const BAY_ZC = ROOMS_Z0 - CENTER_SLOT * ROOM_W - ROOM_W / 2; // pusat z teras

  // --- TANGGA: 1 MENARA FULL-HEIGHT (tengah) di ujung selatan ---
  // Menara = switchback bertumpuk: U-stair lt1->lt2 (bawah) + U-stair lt2->lt3 (atas),
  // footprint XZ sama, yang atas tinggal digeser +FLOOR_GAP. Jadi satu tangga ini
  // naik/turun penuh lt1<->lt3. Flight A barat, landing jauh, Flight B timur.
  const STAIR_XL0 = -2.0, STAIR_XL1 = -0.45;        // Flight A (barat) relatif pusat menara
  const STAIR_XR0 =  0.45, STAIR_XR1 =  2.0;         // Flight B (timur) relatif pusat menara
  const STAIR_XFULL_0 = -2.0, STAIR_XFULL_1 = 2.0;   // landing full
  const STAIR_ZNEAR = 2.5, STAIR_ZFAR = 5.0;         // z pangkal (sisi koridor) & puncak flight
  const STAIR_ZLAND = 5.85;                          // z bordes jauh (rapat ke dinding selatan z=6)
  const TOWER_XC = [0];                              // satu menara tunggal di tengah ujung selatan
  const TOWER_HALF = 2.05;                           // setengah lebar footprint menara (untuk lubang)

  // satu U-stair (2 lantai) pada pusat xc & lantai-bawah bf
  function makeUStair(xc, bf) {
    const yb = bf * FLOOR_GAP, ym = yb + FLOOR_GAP * 0.5, yt = yb + FLOOR_GAP;
    return {
      A: { kind: "flight",  x0: xc + STAIR_XL0,    x1: xc + STAIR_XL1,    zBot: STAIR_ZNEAR, zTop: STAIR_ZFAR,  yBot: yb, yTop: ym, bottomFloor: bf },
      L: { kind: "landing", x0: xc + STAIR_XFULL_0, x1: xc + STAIR_XFULL_1, zBot: STAIR_ZFAR,  zTop: STAIR_ZLAND, y:   ym,            bottomFloor: bf },
      B: { kind: "flight",  x0: xc + STAIR_XR0,    x1: xc + STAIR_XR1,    zBot: STAIR_ZFAR,  zTop: STAIR_ZNEAR, yBot: ym, yTop: yt, bottomFloor: bf },
    };
  }

  // LUBANG sumur tangga di tiap menara. Strip dekat koridor (z < SHAFT_Z0) DISISAKAN solid
  // sebagai bordes lantai untuk transit antar-flight (pendaki pindah dari Flight B ke A di sini).
  const SHAFT_Z0 = 2.7, SHAFT_Z1 = STAIR_ZLAND + 0.05;   // lubang LANTAI
  const CEIL_Z0 = 2.4, CEIL_Z1 = STAIR_ZLAND + 0.1;       // lubang PLAFON (lebih luas; kepala tak nyangkut)
  const FLOOR_HOLES = TOWER_XC.map((xc) => ({ x0: xc - TOWER_HALF, x1: xc + TOWER_HALF, z0: SHAFT_Z0, z1: SHAFT_Z1 }));
  const CEIL_HOLES  = TOWER_XC.map((xc) => ({ x0: xc - TOWER_HALF, x1: xc + TOWER_HALF, z0: CEIL_Z0,  z1: CEIL_Z1 }));

  let IM = null;
  function interiorMaterials() {
    if (IM) return IM;
    const wallTex = makeNoiseTexture({
      base: "#3a3326", blotches: 80, blotchSize: 22, blotchColor: "rgba(18,14,9,A)", blotchAlpha: 0.5,
      streaks: 34, streakColor: "rgba(10,7,5,A)", grain: 14, repeat: 1
    });
    wallTex.repeat.set(3, 1.6);
    const floorTex = makeNoiseTexture({
      base: "#241c12", blotches: 60, blotchSize: 18, blotchColor: "rgba(8,5,3,A)", blotchAlpha: 0.5,
      streaks: 40, streakColor: "rgba(6,4,2,A)", grain: 10, repeat: 1
    });
    floorTex.repeat.set(8, 26);
    IM = {
      wall: new THREE.MeshStandardMaterial({ color: 0x8f846e, map: wallTex, roughness: 0.97, metalness: 0 }),
      wallInner: new THREE.MeshStandardMaterial({ color: 0x6b6150, roughness: 1, metalness: 0 }),
      floor: new THREE.MeshStandardMaterial({ color: 0x6a5638, map: floorTex, roughness: 0.85, metalness: 0.05 }),
      ceil: new THREE.MeshStandardMaterial({ color: 0x121009, roughness: 1, metalness: 0 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x3a2c1c, roughness: 0.8, metalness: 0.05 }),
      woodDark: new THREE.MeshStandardMaterial({ color: 0x271d12, roughness: 0.85, metalness: 0.05 }),
      fabric: new THREE.MeshStandardMaterial({ color: 0x594a54, roughness: 1, metalness: 0 }),
      fabric2: new THREE.MeshStandardMaterial({ color: 0x6a4350, roughness: 1, metalness: 0 }),
      white: new THREE.MeshStandardMaterial({ color: 0xb3aea2, roughness: 0.6, metalness: 0.05 }),
      porcelain: new THREE.MeshStandardMaterial({ color: 0xc6c4bb, roughness: 0.35, metalness: 0.05 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.5, metalness: 0.6 }),
      doorM: new THREE.MeshStandardMaterial({ color: 0x2c2013, roughness: 0.85, metalness: 0.05 }),
      aged: new THREE.MeshStandardMaterial({ color: 0x140f09, roughness: 1, metalness: 0.05 }), // kayu lapuk menghitam
    };
    return IM;
  }

  function buildInterior() {
    if (interiorBuilt) return;
    interiorBuilt = true;
    const M = interiorMaterials();

    // cahaya ambient interior (sangat redup — senter tetap andalan)
    interiorHemi = new THREE.HemisphereLight(0x161a22, 0x04050a, 0.13);
    scene.add(interiorHemi);

    for (let f = 0; f < FLOORS; f++) {
      const g = new THREE.Group();
      g.position.y = f * FLOOR_GAP;
      if (f === FLOORS - 1) buildRoof(f, g, M);   // lantai teratas = ATAP
      else buildFloor(f, g, M);
      g.visible = false;
      floorGroups.push(g);
      scene.add(g);
    }

    // tangga (geometri tetap terlihat, menembus antar-lantai)
    stairGroup = new THREE.Group();
    scene.add(stairGroup);
    // menara tangga (tengah), U-stair bertumpuk: lt1->2, lt2->3, lt3->4(atap)
    stairwells = [];
    for (let t = 0; t < TOWER_XC.length; t++) {
      for (let bf = 0; bf < FLOORS - 1; bf++) {
        const u = makeUStair(TOWER_XC[t], bf);
        stairwells.push(u.A, u.L, u.B);
        buildStairwell(u, M);
      }
    }

    // kunci atap (kamar 313/Maya, lt3) + gerbang terkunci ke lt4
    // (plat nomor kamar sudah otomatis dari getRoomNumber -> kamar ini ber-plat "313")
    buildRoofGate();
    buildRoofKey();
  }

  // satu tangga lengkap = flight A + landing + flight B + railing + lampu + signage
  function buildStairwell(sub, M) {
    const A = sub.A, L = sub.L, B = sub.B;
    const upperFloor = A.bottomFloor + 1;
    const plateNum = upperFloor + 1;          // angka lantai tujuan (2 atau 3)

    // dua flight & satu landing
    buildFlight(A, M);
    buildFlight(B, M);
    buildLanding(L, M);

    // dinding LUAR (barat & timur) sebatas dinding penuh — collision XZ
    const baseY = A.bottomFloor * FLOOR_GAP;
    const wallH = FLOOR_GAP * 1.05;
    const zAll0 = Math.min(A.zBot, A.zTop, L.zBot, L.zTop, B.zBot, B.zTop);
    const zAll1 = Math.max(A.zBot, A.zTop, L.zBot, L.zTop, B.zBot, B.zTop);
    [A.x0, B.x1].forEach((xw) => {
      const zc2 = (zAll0 + zAll1) / 2, zd2 = (zAll1 - zAll0) + 0.3;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, wallH, zd2), M.wall);
      wall.position.set(xw, baseY + wallH / 2, zc2);
      stairGroup.add(wall);
      stairAABBs.push({ minX: xw - WALL_T / 2, maxX: xw + WALL_T / 2, minZ: zc2 - zd2 / 2, maxZ: zc2 + zd2 / 2, fa: A.bottomFloor, fb: upperFloor });
    });

    // RAILING U-shape: barat luar, antara A-B, timur luar, + landing
    addUStairRailings(A, L, B, M);

    // SUMUR tangga (celah antara dua flight) dijadikan KOLOM SOLID: pemain tidak bisa
    // masuk/jatuh ke sumur dari sisi mana pun (sisi luar sudah ketutup dinding menara).
    // z mulai SHAFT_Z0 supaya bordes transit tiap lantai (z < SHAFT_Z0) tetap lega dilewati.
    stairAABBs.push({ minX: A.x1, maxX: B.x0, minZ: SHAFT_Z0, maxZ: STAIR_ZFAR, fa: A.bottomFloor, fb: upperFloor });

    // LAMPU sorot di atas landing — menerangi seluruh tangga
    const cx = (L.x0 + L.x1) / 2;
    const landCz = (L.zBot + L.zTop) / 2;
    const lamp = new THREE.PointLight(0xffd28a, 1.2, 9, 2);
    lamp.position.set(cx, L.y + 2.3, landCz);
    stairGroup.add(lamp);
    indoorLights.push({ pl: lamp, base: 1.2, broken: false });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd28a }));
    bulb.position.copy(lamp.position);
    stairGroup.add(bulb);

    // PLAT SIGN di puncak tangga (atas top step Flight B) — menghadap pemain yang naik
    const plateTex = makeStairSignTexture(plateNum);
    const plateM = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: plateTex, roughness: 0.7, metalness: 0.2,
      emissive: 0x4a3a1d, emissiveIntensity: 0.55, side: THREE.DoubleSide,
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), plateM);
    // Tempel di DINDING ujung di atas bordes (bukan mengambang di jalur) — menghadap
    // balik ke pemain yang menaiki Flight A. farZ = sisi bordes yang dekat dinding luar.
    const farZ = (Math.abs(L.zBot - A.zTop) < 0.01) ? L.zTop : L.zBot;
    const towardWall = (farZ >= A.zTop) ? 1 : -1;
    const cxL = (L.x0 + L.x1) / 2;
    plate.position.set(cxL, L.y + 1.5, farZ + towardWall * 0.04);
    plate.rotation.y = (A.zTop > A.zBot) ? Math.PI : 0;
    stairGroup.add(plate);

    // PANAH lantai di pijakan dasar Flight A (sisi barat)
    const arrowTex = makeStairArrowTexture(plateNum);
    const arrowM = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: arrowTex, transparent: true,
      roughness: 0.95, metalness: 0, emissive: 0x554027, emissiveIntensity: 0.3,
    });
    const arrow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), arrowM);
    arrow.rotation.x = -Math.PI / 2;
    const cxA = (A.x0 + A.x1) / 2;
    const zSignA = (A.zTop - A.zBot) >= 0 ? 1 : -1;
    arrow.position.set(cxA, A.yBot + 0.02, A.zBot + zSignA * 0.6);
    arrow.rotation.z = zSignA > 0 ? Math.PI : 0;
    stairGroup.add(arrow);
  }

  // railing U-shape: tiap flight punya railing di kedua sisi x (luar + dalam), landing rail di sisi luar
  function addUStairRailings(A, L, B, M) {
    const railM = new THREE.MeshStandardMaterial({ color: 0x1d1d20, roughness: 0.55, metalness: 0.6, emissive: 0x0c0c10, emissiveIntensity: 0.1 });
    const rH = 0.95;
    // Flight A — sisi luar (barat) & sisi dalam (tengah)
    addAngledRail(A.x0 + 0.04, A.zBot, A.yBot + rH, A.zTop, A.yTop + rH, railM);
    addPosts(A.x0 + 0.04, A.zBot, A.yBot, A.zTop, A.yTop, rH, M.woodDark, 6);
    addAngledRail(A.x1 - 0.04, A.zBot, A.yBot + rH, A.zTop, A.yTop + rH, railM);
    addPosts(A.x1 - 0.04, A.zBot, A.yBot, A.zTop, A.yTop, rH, M.woodDark, 6);
    // Flight B — sisi luar (timur) & sisi dalam (tengah)
    addAngledRail(B.x1 - 0.04, B.zBot, B.yBot + rH, B.zTop, B.yTop + rH, railM);
    addPosts(B.x1 - 0.04, B.zBot, B.yBot, B.zTop, B.yTop, rH, M.woodDark, 6);
    addAngledRail(B.x0 + 0.04, B.zBot, B.yBot + rH, B.zTop, B.yTop + rH, railM);
    addPosts(B.x0 + 0.04, B.zBot, B.yBot, B.zTop, B.yTop, rH, M.woodDark, 6);
    // Landing — rail di sisi luar (barat & timur), datar
    addAngledRail(L.x0 + 0.04, L.zBot, L.y + rH, L.zTop, L.y + rH, railM);
    addAngledRail(L.x1 - 0.04, L.zBot, L.y + rH, L.zTop, L.y + rH, railM);
    // Landing — rail di SISI JAUH (z far dari koridor) sebagai penutup
    addLandingFarRail(L, A, railM);
    // tiang sudut landing
    [[L.x0 + 0.04, L.zBot], [L.x1 - 0.04, L.zBot], [L.x0 + 0.04, L.zTop], [L.x1 - 0.04, L.zTop]].forEach(([x, z]) => addPostAt(x, z, L.y, rH, M.woodDark));
  }
  function addLandingFarRail(L, A, railM) {
    // sisi landing yang BUKAN bersinggungan dengan Flight A.zTop = sisi jauh
    const farZ = (Math.abs(L.zBot - A.zTop) < 0.01) ? L.zTop : L.zBot;
    const len = L.x1 - L.x0 - 0.08;
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 8), railM);
    rail.rotation.z = Math.PI / 2;     // sumbu Y → X
    rail.position.set((L.x0 + L.x1) / 2, L.y + 0.95, farZ);
    stairGroup.add(rail);
  }

  // anak tangga miring (Flight A / Flight B)
  function buildFlight(fl, M) {
    const w = fl.x1 - fl.x0, cx = (fl.x0 + fl.x1) / 2;
    const zlen = fl.zTop - fl.zBot;
    const zSign = zlen >= 0 ? 1 : -1;
    const steps = 9;
    const dy = (fl.yTop - fl.yBot) / steps;
    const dz = Math.abs(zlen) / steps;
    for (let i = 0; i < steps; i++) {
      const tMid = (i + 0.5) / steps;
      const zStep = fl.zBot + zlen * tMid;
      const yTopStep = fl.yBot + dy * (i + 1);
      const st = new THREE.Mesh(new THREE.BoxGeometry(w, dy + 0.02, dz + 0.04), M.woodDark);
      st.position.set(cx, yTopStep - dy / 2, zStep);
      stairGroup.add(st);
      // strip terang di tepi nosing — bantu mata di gelap
      const nose = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.96, 0.012, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xb59866, roughness: 0.7, metalness: 0.2, emissive: 0x6b4a18, emissiveIntensity: 0.4 })
      );
      const nz = zStep - zSign * (dz / 2 - 0.02);
      nose.position.set(cx, yTopStep - 0.006, nz);
      stairGroup.add(nose);
    }
  }

  // platform datar (landing)
  function buildLanding(ld, M) {
    const w = ld.x1 - ld.x0;
    const cx = (ld.x0 + ld.x1) / 2;
    const dz = Math.abs(ld.zTop - ld.zBot);
    const cz = (ld.zBot + ld.zTop) / 2;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, dz + 0.06), M.woodDark);
    slab.position.set(cx, ld.y - 0.05, cz);
    stairGroup.add(slab);
    // tepi terang di kedua sisi z
    const noseM = new THREE.MeshStandardMaterial({ color: 0xb59866, roughness: 0.7, metalness: 0.2, emissive: 0x6b4a18, emissiveIntensity: 0.4 });
    [ld.zBot, ld.zTop].forEach((zN) => {
      const nose = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.012, 0.04), noseM);
      nose.position.set(cx, ld.y - 0.006, zN);
      stairGroup.add(nose);
    });
  }

  // railing tinggi di kedua sisi — mengikuti profil A/landing/B
  function addStairRailings(A, L, B, M) {
    const railM = new THREE.MeshStandardMaterial({ color: 0x1d1d20, roughness: 0.55, metalness: 0.6, emissive: 0x0c0c10, emissiveIntensity: 0.1 });
    const rH = 0.95;   // tinggi railing dari permukaan tangga/landing
    [A.x0 + 0.06, A.x1 - 0.06].forEach((xr) => {
      // rail miring A: dari (zBot, yBot) ke (zTop, yTop)
      addAngledRail(xr, A.zBot, A.yBot + rH, A.zTop, A.yTop + rH, railM);
      // rail miring B
      addAngledRail(xr, B.zBot, B.yBot + rH, B.zTop, B.yTop + rH, railM);
      // rail datar di landing (y = L.y + rH, z dari landing zBot ke zTop)
      addAngledRail(xr, L.zBot, L.y + rH, L.zTop, L.y + rH, railM);
      // tiang-tiang vertikal sepanjang Flight A
      addPosts(xr, A.zBot, A.yBot, A.zTop, A.yTop, rH, M.woodDark, 5);
      addPosts(xr, B.zBot, B.yBot, B.zTop, B.yTop, rH, M.woodDark, 5);
      // tiang di sudut landing
      addPostAt(xr, L.zBot, L.y, rH, M.woodDark);
      addPostAt(xr, L.zTop, L.y, rH, M.woodDark);
    });
  }
  function addAngledRail(x, z0, y0, z1, y1, mat) {
    const dz = z1 - z0, dy = y1 - y0;
    const len = Math.sqrt(dz * dz + dy * dy);
    if (len < 0.001) return;
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 8), mat);
    rail.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2);
    // Cylinder default sumbu Y (0,1,0). Mau mengarah ke vektor (dy, dz) di bidang YZ
    // -> rotation.x = atan2(dz, dy) (right-hand: rotasi positif memutar Y ke Z+)
    rail.rotation.x = Math.atan2(dz, dy);
    stairGroup.add(rail);
  }
  function addPosts(x, z0, y0, z1, y1, rH, mat, n) {
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1);
      const z = z0 + (z1 - z0) * t, yBase = y0 + (y1 - y0) * t;
      addPostAt(x, z, yBase, rH, mat);
    }
  }
  function addPostAt(x, z, yBase, rH, mat) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, rH, 0.04), mat);
    post.position.set(x, yBase + rH / 2, z);
    stairGroup.add(post);
  }
  // kerb miring rendah di sisi tangga (visual aja, collision dipegang AABB terpisah)
  function addAngledKerb(x, z0, y0, z1, y1, h, mat) {
    const dz = z1 - z0, dy = y1 - y0;
    const len = Math.sqrt(dz * dz + dy * dy);
    if (len < 0.001) return;
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, h, len + 0.06), mat);
    kerb.position.set(x, (y0 + y1) / 2 + h / 2, (z0 + z1) / 2);
    kerb.rotation.x = -Math.atan2(dy, dz);   // miringkan box agar mengikuti tangga
    stairGroup.add(kerb);
  }

  // tekstur plat "↑ LANTAI N" di atas tangga
  function makeStairSignTexture(floorNum) {
    const c = document.createElement("canvas"); c.width = 512; c.height = 256;
    const x = c.getContext("2d");
    // latar logam tua
    const bg = x.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, "#2d2418"); bg.addColorStop(0.5, "#3a2f1f"); bg.addColorStop(1, "#1f1810");
    x.fillStyle = bg; x.fillRect(0, 0, 512, 256);
    x.strokeStyle = "rgba(170,140,90,.55)"; x.lineWidth = 4; x.strokeRect(6, 6, 500, 244);
    x.font = "bold 78px 'Cinzel', 'Times New Roman', serif";
    x.fillStyle = "#e8d09a"; x.textAlign = "center"; x.textBaseline = "middle";
    x.shadowColor = "#000"; x.shadowBlur = 10;
    x.fillText("↑  LANTAI " + floorNum, 256, 132);
    const tex = new THREE.CanvasTexture(c); tex.needsUpdate = true;
    return tex;
  }

  // tekstur panah di lantai (semi-transparan)
  function makeStairArrowTexture(floorNum) {
    const c = document.createElement("canvas"); c.width = 256; c.height = 256;
    const x = c.getContext("2d");
    x.clearRect(0, 0, 256, 256);
    // kepala panah
    x.fillStyle = "rgba(232,208,154,0.85)";
    x.beginPath();
    x.moveTo(128, 24); x.lineTo(228, 144); x.lineTo(178, 144);
    x.lineTo(178, 232); x.lineTo(78, 232); x.lineTo(78, 144); x.lineTo(28, 144);
    x.closePath(); x.fill();
    // tepi panah lebih gelap
    x.strokeStyle = "rgba(60,40,15,0.9)"; x.lineWidth = 4; x.stroke();
    // tulisan "LT N"
    x.font = "bold 44px 'Cinzel', serif";
    x.fillStyle = "#2a1a0a"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText("LT " + floorNum, 128, 190);
    const tex = new THREE.CanvasTexture(c); tex.needsUpdate = true;
    return tex;
  }

  // slab lantai/langit-langit, opsional berlubang (4 panel mengelilingi lubang)
  // slab lantai/plafon dengan 0..N lubang yang BERBAGI rentang z sama (sumur menara kiri & kanan)
  function addSlab(group, y, isCeil, holes, M) {
    const mat = isCeil ? M.ceil : M.floor;
    const rotX = isCeil ? Math.PI / 2 : -Math.PI / 2;
    const left = -FOOT_X, right = FOOT_X, south = SOUTH_Z, north = NORTH_Z; // south > north
    const panel = (cx, cz, w, l) => {
      if (w <= 0.02 || l <= 0.02) return;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
      m.rotation.x = rotX; m.position.set(cx, y, cz); group.add(m);
    };
    if (!holes || holes.length === 0) { panel(0, (south + north) / 2, right - left, south - north); return; }
    const z0 = holes[0].z0, z1 = holes[0].z1;   // semua lubang sebaris z
    panel(0, (north + z0) / 2, right - left, z0 - north);   // band utara penuh (z < z0)
    panel(0, (z1 + south) / 2, right - left, south - z1);   // band selatan penuh (z > z1)
    // band tengah (z0..z1): segmen solid di antara lubang-lubang, barat -> timur
    const sorted = holes.slice().sort((a, b) => a.x0 - b.x0);
    let cur = left;
    for (let i = 0; i < sorted.length; i++) {
      const h = sorted[i];
      if (h.x0 > cur) panel((cur + h.x0) / 2, (z0 + z1) / 2, h.x0 - cur, z1 - z0);
      if (h.x1 > cur) cur = h.x1;
    }
    if (right > cur) panel((cur + right) / 2, (z0 + z1) / 2, right - cur, z1 - z0);
  }

  function buildFloor(f, g, M) {
    const wy = FLOOR_H / 2;
    const FCz = (SOUTH_Z + NORTH_Z) / 2;
    const FW = FOOT_X * 2, FL = SOUTH_Z - NORTH_Z;

    // helper: kotak + (opsional) daftar collision (cukup sekali, lantai 0)
    const box = (w, h, d, x, y, z, mtl, collide) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mtl);
      m.position.set(x, y, z);
      g.add(m);
      if (collide) floorAABBs[f].push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
      return m;
    };

    // lantai & langit-langit (dengan lubang stairwell supaya tangga tembus antar-lantai)
    // f0: lantai utuh, langit-langit berlubang di selatan
    // f1: lantai berlubang selatan, langit-langit berlubang utara
    // f2: lantai berlubang utara, langit-langit utuh
    const floorHoles = (f === 1 || f === 2) ? FLOOR_HOLES : [];   // lt2 & lt3 berlubang (sumur tangga)
    const ceilHoles  = (f === 0 || f === 1 || f === 2) ? CEIL_HOLES : []; // plafon lt1-3 berlubang (tangga tembus ke atap)
    addSlab(g, 0, false, floorHoles, M);
    addSlab(g, FLOOR_H, true, ceilHoles, M);

    // dinding perimeter selatan, utara (solid, tidak ada jendela)
    box(FW, FLOOR_H, WALL_T, 0, wy, SOUTH_Z, M.wall, true);   // selatan
    box(FW, FLOOR_H, WALL_T, 0, wy, NORTH_Z, M.wall, true);   // utara

    // dinding luar barat & timur — DILUBANGI per kamar untuk jendela
    // (mid strip dilubangi window holes; bottom+top strip menerus, kecuali bay gap di timur lt1)
    const WIN_W = 1.7, WIN_H = 1.4, WIN_Y_C = 1.6;
    const winBot = WIN_Y_C - WIN_H / 2;          // 0.9
    const winTop = WIN_Y_C + WIN_H / 2;          // 2.3
    [-1, +1].forEach((sideDir) => {
      const sx = sideDir * FOOT_X;
      const cuts = [];
      for (let i = 0; i < N_SLOTS; i++) {
        const zc = ROOMS_Z0 - i * ROOM_W - ROOM_W / 2;
        if (i === CENTER_SLOT) {
          // bay gap (timur lt1) memotong dinding penuh; selain itu slot tengah solid
          if (sideDir > 0 && f === 0) cuts.push({ zS: zc + ROOM_W / 2, zN: zc - ROOM_W / 2, full: true });
          continue;
        }
        cuts.push({ zS: zc + WIN_W / 2, zN: zc - WIN_W / 2, full: false });
      }
      function strip(yC, yH, fullOnly) {
        let zStart = SOUTH_Z;
        for (const c of cuts) {
          if (fullOnly && !c.full) continue;
          if (zStart > c.zS) box(WALL_T, yH, zStart - c.zS, sx, yC, (zStart + c.zS) / 2, M.wall, true);
          zStart = c.zN;
        }
        if (zStart > NORTH_Z) box(WALL_T, yH, zStart - NORTH_Z, sx, yC, (zStart + NORTH_Z) / 2, M.wall, true);
      }
      strip(winBot / 2, winBot, true);                        // strip bawah jendela (menerus)
      strip((winTop + FLOOR_H) / 2, FLOOR_H - winTop, true);  // strip atas jendela (menerus)
      strip((winBot + winTop) / 2, winTop - winBot, false);   // strip selevel jendela (dilubangi)
    });

    // Teras (bay, lantai 0) punya dinding samping sendiri (M.wall) di
    // z = BAY_ZC ± ROOM_W/2 pada sisi timur. Daftarkan bidang itu lebih dulu
    // supaya kamar timur tetangga TIDAK membangun partisi di tempat yang sama —
    // kalau dobel, dua material beda (wall vs wallInner) berimpit -> z-fighting,
    // tampak sebagai bidang putih polos saat kena senter (bug yg dilaporkan).
    if (f === 0) {
      const zbc = ROOMS_Z0 - CENTER_SLOT * ROOM_W - ROOM_W / 2;  // = BAY_ZC
      builtPartitions.add(f + "|1|" + (zbc - ROOM_W / 2).toFixed(2));
      builtPartitions.add(f + "|1|" + (zbc + ROOM_W / 2).toFixed(2));
    }

    // kamar — slot tengah jadi teras pintu utama (lantai 1) / dinding solid (lantai atas)
    for (let i = 0; i < N_SLOTS; i++) {
      const zc = ROOMS_Z0 - i * ROOM_W - ROOM_W / 2;
      if (i === CENTER_SLOT) {
        box(WALL_T, FLOOR_H, ROOM_W, -CORR_HW, wy, zc, M.wall, true);   // sisi barat: dinding solid
        if (f === 0) buildEntranceBay(f, g, M, zc, box);
        else box(WALL_T, FLOOR_H, ROOM_W, CORR_HW, wy, zc, M.wall, true); // lantai atas: timur juga solid
        continue;
      }
      buildRoom(f, g, M, -1, zc, box, i);
      buildRoom(f, g, M, +1, zc, box, i);
    }

    // lampu koridor (sebagian rusak/berkedip)
    [-7, -21, -35, -49, -63].forEach((lz, idx) => {
      const broken = (idx + f) % 2 === 0;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.5), M.metal);
      lamp.position.set(0, FLOOR_H - 0.05, lz); g.add(lamp);
      const base = broken ? 0.0 : 0.5;
      const pl = new THREE.PointLight(0x6a5326, base, 9, 2);
      pl.position.set(0, FLOOR_H - 0.3, lz); g.add(pl);
      indoorLights.push({ pl, base, broken });
    });

    // kamar mandi bersama (6 bilik) di ujung utara tiap lantai (di pojok, jauh dari tangga tengah)
    buildSharedBathrooms(f, g, M, box);

    // meja belajar BESAR (kayu lapuk menghitam, sedikit berantakan) + kursi 2 baris saling hadap
    const addChair = (cxp, cz, faceDir) => {
      const r = Math.random();
      if (r < 0.28) {                                  // kursi terguling
        const ang = (Math.random() < 0.5 ? 1 : -1) * (1.3 + Math.random() * 0.3);
        const yaw = (Math.random() - 0.5) * 1.4;
        const ox = (Math.random() - 0.5) * 0.6, oz = (Math.random() - 0.5) * 0.6;
        box(0.45, 0.06, 0.45, cxp + ox, 0.24, cz + oz, M.aged, false).rotation.set(0, yaw, ang);
        box(0.06, 0.5, 0.45, cxp + ox + 0.12, 0.3, cz + oz, M.aged, false).rotation.set(0, yaw, ang);
      } else {                                         // kursi berdiri tapi miring/geser dikit
        const jx = (Math.random() - 0.5) * 0.3, jz = (Math.random() - 0.5) * 0.3;
        const yaw = (Math.random() - 0.5) * 0.6;
        box(0.45, 0.06, 0.45, cxp + jx, 0.45, cz + jz, M.aged, false).rotation.y = yaw;
        box(0.06, 0.5, 0.45, cxp + jx - faceDir * 0.2, 0.7, cz + jz, M.aged, false).rotation.y = yaw;
        // kaki kursi (4 batang) — biar tidak melayang
        const c = Math.cos(yaw), sn = Math.sin(yaw);
        [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([lx, lz]) => {
          const rx = lx * c - lz * sn, rz = lx * sn + lz * c;
          box(0.05, 0.42, 0.05, cxp + jx + rx, 0.21, cz + jz + rz, M.aged, false);
        });
      }
    };
    [-1, 1].forEach((side) => {
      const dx = side * 5.0;                          // x meja: antara tangga (±2) & dinding luar (±7.9)
      const z0 = 0.0, z1 = 5.5, zc = (z0 + z1) / 2, len = z1 - z0;
      box(1.4, 0.06, len, dx, 0.78, zc, M.aged, true);   // permukaan meja besar (menghitam)
      [[dx - 0.6, z0 + 0.4], [dx + 0.6, z0 + 0.4], [dx - 0.6, z1 - 0.4], [dx + 0.6, z1 - 0.4]]
        .forEach(([lx, lz]) => box(0.08, 0.76, 0.08, lx, 0.38, lz, M.aged, false));  // kaki meja
      // debu/puing berserakan di atas meja
      for (let d = 0; d < 4; d++) {
        const pz = z0 + 0.6 + Math.random() * (len - 1.2);
        const px = dx + (Math.random() - 0.5) * 1.0;
        const sz = 0.12 + Math.random() * 0.22;
        box(sz, 0.04 + Math.random() * 0.12, sz, px, 0.83, pz, M.aged, false).rotation.y = Math.random() * Math.PI;
      }
      const n = 5;
      for (let i = 0; i < n; i++) {
        const cz = z0 + 0.6 + i * ((len - 1.2) / (n - 1));
        addChair(dx + 1.05, cz, -1);   // baris timur meja, menghadap ke meja (-x)
        addChair(dx - 1.05, cz, +1);   // baris barat meja, menghadap ke meja (+x)
      }
    });
  }

  // ===== ATAP (lantai teratas, lt4) — gudang barang rusak & tak terpakai =====
  function buildRoof(f, g, M) {
    const FW = FOOT_X * 2, FL = SOUTH_Z - NORTH_Z, FCz = (SOUTH_Z + NORTH_Z) / 2;
    const box = (w, h, d, x, y, z, mtl, collide, ry) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mtl);
      m.position.set(x, y, z); if (ry) m.rotation.y = ry; g.add(m);
      if (collide) floorAABBs[f].push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
      return m;
    };
    const cyl = (r, h, x, yy, z, mtl, rot) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12), mtl);
      m.position.set(x, yy, z); if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
      g.add(m); return m;
    };

    // lantai atap (beton) — berlubang di sumur tangga supaya pemain naik tembus ke atap
    addSlab(g, 0, false, FLOOR_HOLES, M);

    // parapet keliling (tembok rendah) — penahan biar tidak jatuh dari atap
    const PH = 1.1, py = PH / 2;
    box(FW, PH, WALL_T, 0, py, SOUTH_Z, M.wall, true);
    box(FW, PH, WALL_T, 0, py, NORTH_Z, M.wall, true);
    box(WALL_T, PH, FL, -FOOT_X, py, FCz, M.wall, true);
    box(WALL_T, PH, FL,  FOOT_X, py, FCz, M.wall, true);

    // ===== KEPALA TANGGA BERATAP (bulkhead) DI LT4 — TERTUTUP PENUH =====
    // Sumur tangga ditutup PENUH (dinding keliling + atap) supaya TIDAK ada lubang nganga
    // di atap (beda dgn lt2/lt3) & hujan tak masuk. Dinding di tepi sumur (x = ±2.05).
    // PINTU terkunci di sisi utara, BUKAAN-nya sejajar Flight B (sisi timur) supaya pemain
    // yang naik tinggal jalan lurus keluar. Pintu (mesh+collision) via buildRoofGate().
    const BH = 2.6, by = BH / 2, bx = 2.05;
    const bz0 = 1.5, bz1 = 5.95, bzc = (bz0 + bz1) / 2, bzd = bz1 - bz0;
    box(bx * 2, BH, WALL_T, 0, by, bz1, M.wall, true);                      // dinding selatan
    box(WALL_T, BH, bzd, -bx, by, bzc, M.wall, true);                       // dinding barat
    box(WALL_T, BH, bzd,  bx, by, bzc, M.wall, true);                       // dinding timur
    box(2.45, BH, WALL_T, -0.825, by, bz0, M.wall, true);                   // dinding utara (kiri; bukaan pintu di kanan/timur)
    box(1.65, 0.5, WALL_T, 1.225, BH - 0.25, bz0, M.wall, false);           // lintel atas pintu
    box(bx * 2 + 0.3, WALL_T, bzd + 0.3, 0, BH, bzc, M.wall, false);        // ATAP penutup PENUH (anti hujan/lubang)
    // lampu redup di dalam kepala tangga (biar tidak gelap gulita -> tidak terkesan bolong)
    const headLamp = new THREE.PointLight(0xffce8a, 0.5, 7, 2);
    headLamp.position.set(0, BH - 0.3, 3.6); g.add(headLamp);
    indoorLights.push({ pl: headLamp, base: 0.5, broken: false });

    // ===== RUANGAN KECIL DI ATAP (gudang barang rusak) — entry agak masuk ke dalam =====
    // di ujung utara atap; aksesnya lewat pintu terkunci di kepala tangga (bulkhead) tadi.
    const RH = 2.6, rry = RH / 2, rrz = -61.5;
    const rdgap = 1.4, rfseg = (5.0 - rdgap) / 2;
    box(5.0, RH, WALL_T, 0, rry, -64.0, M.wall, true);                          // dinding belakang
    box(WALL_T, RH, 5.0, -2.5, rry, rrz, M.wall, true);                         // dinding barat
    box(WALL_T, RH, 5.0,  2.5, rry, rrz, M.wall, true);                         // dinding timur
    box(rfseg, RH, WALL_T, -(rdgap / 2 + rfseg / 2), rry, -59.0, M.wall, true); // depan kiri
    box(rfseg, RH, WALL_T,  (rdgap / 2 + rfseg / 2), rry, -59.0, M.wall, true); // depan kanan
    box(rdgap, 0.5, WALL_T, 0, RH - 0.25, -59.0, M.wall, false);                // lintel atas pintu
    box(WALL_T, RH, 0.7, -rdgap / 2, rry, -59.35, M.wall, true);                // alcove kiri (masuk ~0.7m)
    box(WALL_T, RH, 0.7,  rdgap / 2, rry, -59.35, M.wall, true);                // alcove kanan
    box(5.0, WALL_T, 5.0, 0, RH, rrz, M.ceil, false);                           // atap ruangan
    box(1.2, 0.06, 0.6, -1.3, 0.75, -62.8, M.wood, false, 0.1);                 // meja tua
    box(0.9, 1.7, 0.5, 1.7, 0.85, -63.1, M.woodDark, true, 0.0);                // lemari rusak
    box(0.5, 0.45, 0.5, 0.2, 0.22, -60.6, M.woodDark, false, 0.6);              // puing
    const roomLamp = new THREE.PointLight(0xffce8a, 0.45, 6, 2);
    roomLamp.position.set(0, RH - 0.3, rrz); g.add(roomLamp);
    indoorLights.push({ pl: roomLamp, base: 0.45, broken: false });

    // cahaya bulan redup kebiruan
    const moon1 = new THREE.PointLight(0x6678b0, 0.55, 70, 1.4); moon1.position.set(0, 10, -30); g.add(moon1);
    const moon2 = new THREE.PointLight(0x4a5680, 0.40, 50, 1.6); moon2.position.set(2, 8, -56); g.add(moon2);

    // ===== BARANG RUSAK / TAK TERPAKAI =====
    // tangki air tua besar
    cyl(1.0, 2.2, 5.2, 1.1, -14, M.metal);
    floorAABBs[f].push({ minX: 4.0, maxX: 6.4, minZ: -15.2, maxZ: -12.8 });
    // drum berkarat (ada yang tumbang)
    cyl(0.45, 0.95, -5.4, 0.47, -9.0, M.metal);
    cyl(0.45, 0.95, -4.5, 0.47, -10.3, M.metal);
    cyl(0.45, 0.95, -5.1, 0.50, -11.2, M.metal, [0.5, 0, 0.25]);
    // peti kayu rusak (tumpuk + miring)
    box(1.3, 1.2, 1.3, 4.2, 0.6, -26.0, M.wood, true);
    box(1.1, 1.0, 1.1, 4.4, 1.7, -26.2, M.woodDark, false, 0.4);
    box(1.2, 1.1, 1.2, 2.6, 0.55, -27.0, M.wood, true, 0.8);
    // lemari tua tumbang
    const cab = box(0.55, 1.9, 1.9, -4.5, 0.55, -32.0, M.woodDark, false);
    cab.rotation.z = Math.PI / 2;
    floorAABBs[f].push({ minX: -5.5, maxX: -3.5, minZ: -33.0, maxZ: -31.0 });
    // kasur bekas lusuh
    box(2.0, 0.22, 1.1, -5.0, 0.12, -42.0, M.fabric, false, 0.3);
    box(2.0, 0.22, 1.1, -3.2, 0.12, -43.0, M.fabric2, false, -0.2);
    // papan-papan berserakan
    [[2.5, -38.0, 0.3], [2.9, -38.7, -0.5], [2.2, -39.3, 0.9]].forEach(([x, z, ry]) =>
      box(2.4, 0.07, 0.28, x, 0.04, z, M.wood, false, ry));
    // pipa-pipa rebahan
    cyl(0.12, 3.2, -3.0, 0.13, -48.0, M.metal, [0, 0, Math.PI / 2]);
    cyl(0.12, 3.2, -2.6, 0.13, -48.6, M.metal, [0, 0.3, Math.PI / 2]);
    // tumpukan puing kecil
    box(0.6, 0.5, 0.6, 5.2, 0.25, -52.0, M.woodDark, false, 0.5);
    box(0.5, 0.4, 0.5, 5.6, 0.20, -52.6, M.wall, false, -0.4);
    box(0.4, 0.35, 0.45, 4.8, 0.18, -51.5, M.woodDark, false, 0.9);
    // kursi patah
    box(0.5, 0.08, 0.5, 3.2, 0.45, -19.0, M.wood, false, 0.6);
    box(0.5, 0.6, 0.08, 3.0, 0.6, -19.2, M.wood, false, 0.6);
  }

  function buildRoom(f, g, M, side, zc, box, slotIndex) {
    const wy = FLOOR_H / 2;
    const fx = side * CORR_HW;                 // dinding depan (sisi koridor)
    const halfSeg = (ROOM_W - DOOR_W) / 2;     // segmen dinding depan kiri/kanan pintu

    // dinding depan (dua segmen, ada bukaan pintu di tengah)
    box(WALL_T, FLOOR_H, halfSeg, fx, wy, zc - (DOOR_W / 2 + halfSeg / 2), M.wall, true);
    box(WALL_T, FLOOR_H, halfSeg, fx, wy, zc + (DOOR_W / 2 + halfSeg / 2), M.wall, true);
    box(WALL_T, 0.8, DOOR_W, fx, FLOOR_H - 0.4, zc, M.wall, false); // lintel atas pintu
    // Dinding belakang TIDAK dibangun di sini: dinding perimeter barat/timur
    // (di ±FOOT_X) sudah menutup sisi luar kamar. Membangun ulang di bidang yang
    // sama membuat dua permukaan berimpit -> z-fighting (warna dinding berkedip/rusak).
    //
    // Dinding samping (partisi antar-kamar) dibangun via dedup: kamar bersebelahan
    // berbagi bidang partisi yang SAMA (zc±ROOM_W/2). Tanpa dedup, tiap partisi
    // dibangun dua kali -> juga z-fighting.
    const sx = side * (CORR_HW + ROOM_D / 2);
    [zc - ROOM_W / 2, zc + ROOM_W / 2].forEach((zEdge) => {
      const key = f + "|" + side + "|" + zEdge.toFixed(2);
      if (builtPartitions.has(key)) return;   // sudah dibangun kamar tetangga
      builtPartitions.add(key);
      box(ROOM_D, FLOOR_H, WALL_T, sx, wy, zEdge, M.wallInner, true);
    });

    // JENDELA di dinding belakang (lihat malam di luar)
    addRoomWindow(g, M, side, zc);

    // daun pintu kamar — TERTUTUP & interaktif (tekan E untuk buka/tutup)
    const hingeZ = zc - DOOR_W / 2;            // engsel di tepi -z bukaan
    const pivot = new THREE.Group();
    pivot.position.set(fx, 0, hingeZ);
    const ph = FLOOR_H - 0.85;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.06, ph, DOOR_W * 0.98), M.doorM);
    panel.position.set(0, ph / 2 + 0.02, DOOR_W / 2);
    pivot.add(panel);
    [side * 0.09, -side * 0.09].forEach((kx) => {   // gagang di KEDUA sisi (luar & dalam)
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), M.metal);
      knob.position.set(kx, ph / 2, DOOR_W * 0.86); pivot.add(knob);
    });
    g.add(pivot);

    // PLAT NOMOR KAMAR di atas pintu (menghadap koridor)
    addRoomNumberPlate(g, side, zc, getRoomNumber(f, slotIndex, side));

    const colId = doorColliders.length;
    doorColliders.push({ floor: f, open: false, minX: fx - 0.12, maxX: fx + 0.12, minZ: zc - DOOR_W / 2, maxZ: zc + DOOR_W / 2 });
    doors.push({ floor: f, pivot, x: fx, z: zc, side: side, open: false, angle: 0, target: 0, colId: colId });

    furnishRoom(f, g, M, side, zc, box, slotIndex);
  }

  // hitung nomor kamar 3-digit: (lantai+1)*100 + urutan
  // sisi kiri (barat, side=-1): 1..13, sisi kanan (timur, side=+1): 14..26
  // slot tengah (CENTER_SLOT) di-skip karena itu teras pintu utama
  function getRoomNumber(f, slotIndex, side) {
    const seq = slotIndex < CENTER_SLOT ? slotIndex + 1 : slotIndex;
    const sideOff = side === -1 ? 0 : 13;
    return (f + 1) * 100 + seq + sideOff;
  }

  // jendela kamar — kaca menampilkan tekstur malam berhujan (lampu jauh + bayang pohon)
  let _winTexCache = null;
  function makeWindowNightTexture() {
    if (_winTexCache) return _winTexCache;
    const c = document.createElement("canvas"); c.width = 256; c.height = 256;
    const x = c.getContext("2d");
    // langit malam: gradient biru gelap → hampir hitam di bawah
    const sky = x.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, "#0a1a36"); sky.addColorStop(0.55, "#080d1c"); sky.addColorStop(1, "#020308");
    x.fillStyle = sky; x.fillRect(0, 0, 256, 256);
    // lampu kota / titik samar di kejauhan
    for (let i = 0; i < 12; i++) {
      const px = Math.random() * 256, py = 60 + Math.random() * 80;
      const r = 2 + Math.random() * 5;
      const gr = x.createRadialGradient(px, py, 0, px, py, r * 4);
      gr.addColorStop(0, "rgba(240,200,110,0.55)");
      gr.addColorStop(0.5, "rgba(240,200,110,0.15)");
      gr.addColorStop(1, "rgba(240,200,110,0)");
      x.fillStyle = gr; x.fillRect(px - r * 4, py - r * 4, r * 8, r * 8);
    }
    // siluet pohon / atap gedung di kejauhan
    x.fillStyle = "rgba(0,0,0,0.65)";
    x.beginPath(); x.moveTo(0, 256);
    for (let i = 0; i <= 12; i++) {
      const px = (i * 256) / 12;
      const py = 150 + Math.sin(i * 1.4) * 18 - Math.random() * 12;
      x.lineTo(px, py);
    }
    x.lineTo(256, 256); x.closePath(); x.fill();
    // refleksi noda pada kaca (sedikit kabut) — hujan dipindah ke layer animasi terpisah
    const haze = x.createLinearGradient(0, 0, 0, 256);
    haze.addColorStop(0, "rgba(40,55,90,0.18)"); haze.addColorStop(1, "rgba(40,55,90,0)");
    x.fillStyle = haze; x.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c); tex.needsUpdate = true;
    _winTexCache = tex; return tex;
  }

  // texture hujan tileable (background transparan, garis hujan) — di-offset per frame
  let _winRainTex = null;
  function makeWindowRainTexture() {
    if (_winRainTex) return _winRainTex;
    const c = document.createElement("canvas"); c.width = 256; c.height = 256;
    const x = c.getContext("2d");
    x.clearRect(0, 0, 256, 256);
    x.strokeStyle = "rgba(180,205,235,0.32)"; x.lineWidth = 1.1;
    // 110 garis dengan wrap vertikal supaya seamless saat di-tile
    for (let i = 0; i < 110; i++) {
      const sx = Math.random() * 256, sy = Math.random() * 256;
      x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx - 4, sy + 22); x.stroke();
      // duplikat di sisi seberang biar garis yang potong pinggir tetap seamless
      if (sy + 22 > 256) {
        x.beginPath(); x.moveTo(sx, sy - 256); x.lineTo(sx - 4, sy + 22 - 256); x.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c); tex.needsUpdate = true;
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    _winRainTex = tex; return tex;
  }

  function addRoomWindow(g, M, side, zc) {
    const winW = 1.7, winH = 1.4, winY = 1.6;
    const wx = side * (FOOT_X - 0.02);     // sedikit di dalam dari dinding belakang

    // panel "pemandangan luar" (langit malam + hujan + lampu jauh) di luar lubang dinding,
    // sedikit lebih besar dari lubang biar tepi tidak terlihat dari sudut menyimpang
    const backTex = makeWindowNightTexture();
    const backM = new THREE.MeshBasicMaterial({
      color: 0xffffff, map: backTex, side: THREE.DoubleSide,
    });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(winW + 0.4, winH + 0.4), backM);
    back.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    back.position.set(side * (FOOT_X + 0.18), winY, zc);
    g.add(back);

    // layer hujan animasi (texture tileable, di-scroll lewat offset per frame)
    const rainTex = makeWindowRainTexture();
    const rainM = new THREE.MeshBasicMaterial({
      color: 0xffffff, map: rainTex, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
    });
    const rain = new THREE.Mesh(new THREE.PlaneGeometry(winW + 0.35, winH + 0.35), rainM);
    rain.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    rain.position.set(side * (FOOT_X + 0.16), winY, zc);
    g.add(rain);

    // kaca — transparan dengan tint biru-kehitaman tipis (refleksi kaca malam)
    const glassM = new THREE.MeshStandardMaterial({
      color: 0xb8d4e6,
      roughness: 0.05, metalness: 0.4,
      transparent: true, opacity: 0.22,
      side: THREE.DoubleSide,
    });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), glassM);
    glass.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    glass.position.set(wx, winY, zc);
    g.add(glass);

    // bingkai kayu (4 batang + 1 muntiran vertikal + 1 horizontal)
    const fMat = M.woodDark;
    const tk = 0.05;
    const offX = -side * 0.04;             // bingkai sedikit menonjol ke kamar
    const tox = wx + offX;
    // atas
    let bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, tk, winW + 0.12), fMat);
    bar.position.set(tox, winY + winH / 2 + tk / 2, zc); g.add(bar);
    // bawah
    bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, tk, winW + 0.12), fMat);
    bar.position.set(tox, winY - winH / 2 - tk / 2, zc); g.add(bar);
    // kiri
    bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, winH + 0.08, tk), fMat);
    bar.position.set(tox, winY, zc - winW / 2 - tk / 2); g.add(bar);
    // kanan
    bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, winH + 0.08, tk), fMat);
    bar.position.set(tox, winY, zc + winW / 2 + tk / 2); g.add(bar);
    // muntiran tengah vertikal
    bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, winH, 0.04), fMat);
    bar.position.set(tox, winY, zc); g.add(bar);
    // muntiran tengah horizontal
    bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, winW), fMat);
    bar.position.set(tox, winY, zc); g.add(bar);
  }

  // plat nomor di atas pintu kamar (cached per nomor)
  const _numTexCache = {};
  function makeRoomNumberTexture(num) {
    if (_numTexCache[num]) return _numTexCache[num];
    const c = document.createElement("canvas"); c.width = 256; c.height = 128;
    const x = c.getContext("2d");
    // latar kuningan / logam pudar
    const bg = x.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, "#3a2c14"); bg.addColorStop(0.5, "#5a4422"); bg.addColorStop(1, "#28200e");
    x.fillStyle = bg; x.fillRect(0, 0, 256, 128);
    // bingkai dalam
    x.strokeStyle = "rgba(190,150,80,0.65)"; x.lineWidth = 3;
    x.strokeRect(6, 6, 244, 116);
    // baut sudut
    x.fillStyle = "#1a120a";
    [[14, 14], [242, 14], [14, 114], [242, 114]].forEach(([px, py]) => {
      x.beginPath(); x.arc(px, py, 3, 0, 7); x.fill();
    });
    // nomor
    x.font = "bold 72px 'Cinzel', 'Times New Roman', serif";
    x.fillStyle = "#f0d490";
    x.textAlign = "center"; x.textBaseline = "middle";
    x.shadowColor = "#000"; x.shadowBlur = 6;
    x.fillText(String(num), 128, 68);
    const tex = new THREE.CanvasTexture(c); tex.needsUpdate = true;
    _numTexCache[num] = tex; return tex;
  }

  function addRoomNumberPlate(g, side, zc, num) {
    const tex = makeRoomNumberTexture(num);
    const plateM = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: tex,
      roughness: 0.55, metalness: 0.35,
      emissive: 0x4a3a1d, emissiveIntensity: 0.4,
      side: THREE.DoubleSide,
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.28), plateM);
    // plate ditempel di sisi koridor dari lintel (cukup menonjol agar tidak nge-z-fight)
    const fx = side * CORR_HW;
    plate.position.set(fx - side * 0.12, FLOOR_H - 0.35, zc);
    plate.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    g.add(plate);
  }

  // LEMARI yang bisa dibuka: carcass (sisi solid) + 1 daun pintu berayun (masuk daftar doors[])
  function buildCabinet(f, g, M, s, cz, box) {
    const D = 0.6, W = 1.2, H = 2.1;
    const backX = s * (FOOT_X - 0.06);
    const cx = backX - s * (D / 2);
    const frontX = backX - s * D;
    box(0.05, H, W, backX, H / 2, cz, M.woodDark, false);            // dinding belakang
    box(D, H, 0.05, cx, H / 2, cz - W / 2, M.woodDark, true);        // sisi -z (solid)
    box(D, H, 0.05, cx, H / 2, cz + W / 2, M.woodDark, true);        // sisi +z (solid)
    box(D, 0.05, W, cx, H - 0.02, cz, M.woodDark, false);            // atas
    box(D, 0.05, W, cx, 0.02, cz, M.woodDark, false);               // bawah
    box(D * 0.92, 0.04, W * 0.92, cx, H * 0.5, cz, M.woodDark, false); // rak tengah
    // daun pintu (engsel di tepi -z, berayun ke dalam kamar)
    const ph = H - 0.06;
    const pivot = new THREE.Group();
    pivot.position.set(frontX, 0, cz - W / 2);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.05, ph, W * 0.96), M.doorM);
    panel.position.set(0, ph / 2 + 0.02, W / 2);
    pivot.add(panel);
    [0.08, -0.08].forEach((kx) => {                 // gagang kedua sisi
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), M.metal);
      k.position.set(kx, ph / 2, W * 0.85); pivot.add(k);
    });
    g.add(pivot);
    const colId = doorColliders.length;
    doorColliders.push({ floor: f, open: false, minX: frontX - 0.1, maxX: frontX + 0.1, minZ: cz - W / 2, maxZ: cz + W / 2 });
    doors.push({ floor: f, pivot, x: frontX, z: cz, side: s, open: false, angle: 0, target: 0, colId: colId, cabinet: true });
  }

  // kamar wanita: kasur, lemari, meja belajar + kursi (kamar mandi sekarang bersama di ujung gedung)
  function furnishRoom(f, g, M, side, zc, box, slotIndex) {
    const s = side;
    // kamar 313 (Maya): lt3 (f=2), sisi barat (side=-1), slot 13 — tetap bersih & rapi
    const isMaya = (f === 2 && side === -1 && slotIndex === 13);
    const fab = (Math.random() < 0.5) ? M.fabric : M.fabric2;

    const bedX = s * (FOOT_X - 1.1);

    if (isMaya) {
      // ---- KAMAR MAYA: bersih, rapi, normal ----
      box(2.0, 0.3, 1.25, bedX, 0.15, zc, M.wood, true);
      const matt = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.2, 1.15), fab);
      matt.position.set(bedX, 0.4, zc); g.add(matt);
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.85), M.white);
      pil.position.set(s * (FOOT_X - 0.5), 0.52, zc); g.add(pil);

      buildCabinet(f, g, M, s, zc + ROOM_W / 2 - 0.75, box);

      const deskX = s * (FOOT_X - 0.55), deskZ = zc - ROOM_W / 2 + 0.85;
      box(0.95, 0.06, 1.1, deskX, 0.76, deskZ, M.wood, true);
      box(0.06, 0.76, 0.06, deskX - 0.4, 0.38, deskZ - 0.45, M.woodDark, false);
      box(0.06, 0.76, 0.06, deskX + 0.4, 0.38, deskZ + 0.45, M.woodDark, false);
      box(0.06, 0.76, 0.06, deskX - 0.4, 0.38, deskZ + 0.45, M.woodDark, false);
      box(0.06, 0.76, 0.06, deskX + 0.4, 0.38, deskZ - 0.45, M.woodDark, false);
      const chair = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.45), M.woodDark);
      seat.position.y = 0.45; chair.add(seat);
      [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), M.woodDark);
        leg.position.set(lx, 0.21, lz); chair.add(leg);
      });
      const backr = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.06), M.woodDark);
      backr.position.set(0, 0.7, -0.2); chair.add(backr);
      chair.position.set(s * (FOOT_X - 1.4), 0, deskZ);
      g.add(chair);
      return;
    }

    // ---- KAMAR RUSAK: kotor, berantakan, hampir hancur ----
    const crackMat = new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 1, metalness: 0 });

    // kasur lapuk — rangka hitam, kasur menghitam, miring sedikit
    const bedTilt = (Math.random() - 0.5) * 0.08;
    const bedMesh = box(2.0, 0.3, 1.25, bedX, 0.15, zc, M.aged, true);
    if (bedMesh) bedMesh.rotation.z = bedTilt;
    const matt = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 1.15), M.aged);
    matt.position.set(bedX, 0.37, zc);
    matt.rotation.z = bedTilt * 0.6;
    g.add(matt);
    // bantal kotor — hanya 40% masih ada, dan kusam
    if (Math.random() < 0.4) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.85), M.aged);
      pil.position.set(s * (FOOT_X - 0.5), 0.49, zc + (Math.random() - 0.5) * 0.45);
      pil.rotation.z = (Math.random() - 0.5) * 0.35;
      g.add(pil);
    }

    // lemari (tetap interaktif, tapi warna sudah lapuk dari M.aged pada buildCabinet)
    buildCabinet(f, g, M, s, zc + ROOM_W / 2 - 0.75, box);

    // meja belajar lapuk + kaki yang kelihatan mau patah
    const deskX = s * (FOOT_X - 0.55), deskZ = zc - ROOM_W / 2 + 0.85;
    const deskMesh = box(0.95, 0.06, 1.1, deskX, 0.76, deskZ, M.aged, true);
    if (deskMesh) deskMesh.rotation.z = (Math.random() - 0.5) * 0.06;
    box(0.06, 0.76, 0.06, deskX - 0.4, 0.38, deskZ - 0.45, M.aged, false);
    box(0.06, 0.76, 0.06, deskX + 0.4, 0.38, deskZ + 0.45, M.aged, false);
    box(0.06, 0.76, 0.06, deskX - 0.4, 0.38, deskZ + 0.45, M.aged, false);
    box(0.06, 0.76, 0.06, deskX + 0.4, 0.38, deskZ - 0.45, M.aged, false);

    // kursi — 75% terguling
    const tipped = Math.random() < 0.75;
    const chair = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.45), M.aged);
    seat.position.y = 0.45; chair.add(seat);
    [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), M.aged);
      leg.position.set(lx, 0.21, lz); chair.add(leg);
    });
    const backr = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.06), M.aged);
    backr.position.set(0, 0.7, -0.2); chair.add(backr);
    const chairJx = (Math.random() - 0.5) * 0.5, chairJz = (Math.random() - 0.5) * 0.5;
    chair.position.set(s * (FOOT_X - 1.4) + chairJx, 0, deskZ + chairJz);
    if (tipped) { chair.rotation.z = Math.PI / 2.2; chair.position.y = 0.25; }
    g.add(chair);

    // puing & debris berserakan di lantai (5-9 bongkah)
    const nDebris = 5 + Math.floor(Math.random() * 5);
    for (let d = 0; d < nDebris; d++) {
      const px = s * (CORR_HW + 0.5 + Math.random() * (ROOM_D - 1.0));
      const pz = zc + (Math.random() - 0.5) * (ROOM_W - 0.6);
      const sw = 0.08 + Math.random() * 0.28, sh = 0.03 + Math.random() * 0.09, sd = sw * (0.5 + Math.random());
      const dm = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd), M.aged);
      dm.position.set(px, sh / 2, pz);
      dm.rotation.y = Math.random() * Math.PI;
      g.add(dm);
    }

    // retakan & noda di dinding belakang (2-4 garis tipis gelap)
    const wallX = s * FOOT_X;
    const nCracks = 2 + Math.floor(Math.random() * 3);
    for (let c = 0; c < nCracks; c++) {
      const crackZ = zc + (Math.random() - 0.5) * (ROOM_W - 0.8);
      const crackY = 0.5 + Math.random() * 1.9;
      const crackH = 0.15 + Math.random() * 0.75;
      const crackD = 0.025 + Math.random() * 0.035;
      const cr = new THREE.Mesh(new THREE.BoxGeometry(0.025, crackH, crackD), crackMat);
      cr.position.set(wallX - s * 0.015, crackY, crackZ);
      cr.rotation.z = (Math.random() - 0.5) * 0.45;
      g.add(cr);
    }

  }

  // KAMAR MANDI BERSAMA — 3 bilik di sudut kanan + 3 di sudut kiri, ujung utara tiap lantai
  function buildSharedBathrooms(f, g, M, box) {
    const wy = FLOOR_H / 2;
    const zc0 = CORR_ZMIN - 1.4;            // bilik pertama (dekat ujung utara)
    const dz = 1.55;                         // jarak antar bilik
    [-1, 1].forEach((side) => {
      for (let k = 0; k < 3; k++) {
        buildToiletStall(f, g, M, side, zc0 - k * dz, box);
      }
    });
    // papan penanda kecil di mulut area (sekadar penegas) — lampu redup kehijauan
    const lamp = new THREE.PointLight(0x2f5340, 0.4, 7, 2);
    lamp.position.set(0, FLOOR_H - 0.4, CORR_ZMIN - 2.0); g.add(lamp);
    indoorLights.push({ pl: lamp, base: 0.4, broken: false });
  }

  // satu bilik kamar mandi (pintu bisa dibuka seperti pintu kamar)
  function buildToiletStall(f, g, M, side, zc, box) {
    const wy = FLOOR_H / 2;
    const backX = side * FOOT_X;             // dinding luar (sudah ada perimeter)
    const innerX = side * (FOOT_X - 1.7);    // bidang pintu (menghadap ke tengah)
    const cx = (backX + innerX) / 2, depth = Math.abs(backX - innerX);
    const SW = 1.45;                          // lebar bilik (sumbu z)

    // dua dinding sekat (sejajar x) + sedikit dinding atas pintu
    box(depth, FLOOR_H, WALL_T, cx, wy, zc - SW / 2, M.white, true);
    box(depth, FLOOR_H, WALL_T, cx, wy, zc + SW / 2, M.white, true);
    // segmen dinding depan kiri/kanan bukaan pintu
    const gap = 0.95, seg = (SW - gap) / 2;
    box(WALL_T, FLOOR_H, seg, innerX, wy, zc - (gap / 2 + seg / 2), M.white, true);
    box(WALL_T, FLOOR_H, seg, innerX, wy, zc + (gap / 2 + seg / 2), M.white, true);
    box(WALL_T, 0.7, gap, innerX, FLOOR_H - 0.35, zc, M.white, false); // lintel

    // kloset + wastafel di dalam
    box(0.45, 0.42, 0.5, side * (FOOT_X - 0.55), 0.21, zc, M.porcelain, false);
    box(0.45, 0.4, 0.18, side * (FOOT_X - 0.3), 0.42, zc, M.porcelain, false);

    // pintu bilik (engsel di tepi -z bukaan) — interaktif
    const ph = FLOOR_H - 0.6;
    const hingeZ = zc - gap / 2;
    const pivot = new THREE.Group();
    pivot.position.set(innerX, 0, hingeZ);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.06, ph, gap * 0.96), M.doorM);
    panel.position.set(0, ph / 2 + 0.02, gap / 2);
    pivot.add(panel);
    [0.09, -0.09].forEach((kx) => {                 // gagang di kedua sisi
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), M.metal);
      k.position.set(kx, ph / 2, gap * 0.86); pivot.add(k);
    });
    g.add(pivot);

    const colId = doorColliders.length;
    doorColliders.push({ floor: f, open: false, minX: innerX - 0.12, maxX: innerX + 0.12, minZ: zc - gap / 2, maxZ: zc + gap / 2 });
    // ayun ke arah tengah koridor (keluar dari bilik)
    doors.push({ floor: f, pivot, x: innerX, z: zc, side: side, open: false, angle: 0, target: 0, colId: colId, openAng: side * 1.35 });
  }

  // teras pintu utama yang mencorong ke depan di tengah lantai 1
  function buildEntranceBay(f, g, M, zc, box) {
    const wy = FLOOR_H / 2;
    const corrX = CORR_HW, xOut = BAY_OUT;
    const sideLen = xOut - corrX, sideCx = (corrX + xOut) / 2;
    const patchLen = xOut - FOOT_X, patchCx = (FOOT_X + xOut) / 2;

    // lantai & langit-langit bagian yang mencorong
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(patchLen, ROOM_W), M.floor);
    fl.rotation.x = -Math.PI / 2; fl.position.set(patchCx, 0, zc); g.add(fl);
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(patchLen, ROOM_W), M.ceil);
    cl.rotation.x = Math.PI / 2; cl.position.set(patchCx, FLOOR_H, zc); g.add(cl);

    // dinding samping teras (membungkus lorong menonjol)
    box(sideLen, FLOOR_H, WALL_T, sideCx, wy, zc - ROOM_W / 2, M.wall, true);
    box(sideLen, FLOOR_H, WALL_T, sideCx, wy, zc + ROOM_W / 2, M.wall, true);

    // dinding ujung depan dengan bukaan pintu ganda lebar
    const endGap = 2.4, seg = (ROOM_W - endGap) / 2;
    box(WALL_T, FLOOR_H, seg, xOut, wy, zc - (endGap / 2 + seg / 2), M.wall, true);
    box(WALL_T, FLOOR_H, seg, xOut, wy, zc + (endGap / 2 + seg / 2), M.wall, true);
    box(WALL_T, 0.9, endGap, xOut, FLOOR_H - 0.45, zc, M.wall, false); // lintel

    // lampu teras (penanda jelas: ini pintu keluar/masuk)
    const lamp = new THREE.PointLight(0x9a7a3a, 0.7, 9, 2);
    lamp.position.set(xOut - 1.3, FLOOR_H - 0.4, zc); g.add(lamp);
    indoorLights.push({ pl: lamp, base: 0.7, broken: false });

    // collider pintu utama (aktif saat tertutup)
    mainDoorColId = doorColliders.length;
    doorColliders.push({ floor: f, open: false, minX: xOut - 0.14, maxX: xOut + 0.14, minZ: zc - endGap / 2, maxZ: zc + endGap / 2 });

    // PINTU UTAMA — dua daun, berayun terbuka
    const ph = FLOOR_H - 0.55;
    [-1, 1].forEach((sgn) => {
      const hingeZ = zc + sgn * (endGap / 2);
      const pivot = new THREE.Group();
      pivot.position.set(xOut, 0, hingeZ);
      const leafW = (endGap / 2) * 0.96;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.07, ph, leafW), M.doorM);
      panel.position.set(0, ph / 2 + 0.02, -sgn * leafW / 2);
      pivot.add(panel);
      [0.1, -0.1].forEach((kx) => {                 // gagang di kedua sisi tiap daun
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), M.metal);
        k.position.set(kx, ph / 2, -sgn * leafW * 0.86); pivot.add(k);
      });
      g.add(pivot);
      doors.push({ floor: f, pivot, x: xOut, z: zc, side: sgn, open: false, angle: 0, target: 0, colId: mainDoorColId, main: true, openAng: sgn * 1.3 });
    });
    mainDoorPos = { x: xOut, z: zc };
  }

  /* -------- collision indoor: dorong pemain keluar tembok -------- */
  function pushOutAABB(p, w) {
    const cx = clamp(p.x, w.minX, w.maxX);
    const cz = clamp(p.z, w.minZ, w.maxZ);
    const dx = p.x - cx, dz = p.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= PLAYER_R * PLAYER_R) return;
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2), push = PLAYER_R - d;
      p.x += (dx / d) * push; p.z += (dz / d) * push;
    } else {
      // pusat di dalam kotak: dorong keluar lewat sisi terdekat
      const mx = (w.minX + w.maxX) / 2, mz = (w.minZ + w.maxZ) / 2;
      const ox = Math.min(p.x - w.minX, w.maxX - p.x);
      const oz = Math.min(p.z - w.minZ, w.maxZ - p.z);
      if (ox < oz) p.x += (p.x < mx ? -1 : 1) * (ox + PLAYER_R);
      else p.z += (p.z < mz ? -1 : 1) * (oz + PLAYER_R);
    }
  }
  // tinggi permukaan pijakan suatu zona tangga di posisi (x,z) tertentu
  function stairSurfaceAt(sw, z) {
    if (sw.kind === "landing") return sw.y;
    let t = (z - sw.zBot) / (sw.zTop - sw.zBot);
    t = clamp(t, 0, 1);
    return sw.yBot + t * (sw.yTop - sw.yBot);
  }
  function resolveIndoorCollision(p) {
    const arr = floorAABBs[currentFloor] || [];
    const feetY = p.y - eyeH;
    for (let iter = 0; iter < 2; iter++) {
      for (let k = 0; k < arr.length; k++) pushOutAABB(p, arr[k]);
      for (let k = 0; k < doorColliders.length; k++) {
        const dc = doorColliders[k];
        if (dc.floor === currentFloor && !dc.open) pushOutAABB(p, dc);
      }
      for (let k = 0; k < stairAABBs.length; k++) {
        const sa = stairAABBs[k];
        if (sa.fa === currentFloor || sa.fb === currentFloor) pushOutAABB(p, sa);
      }
      // BADAN TANGGA solid: cegah pemain nyusup ke KOLONG tangga (berdiri di bawah flight
      // pada level lantai). TAPI jangan ganggu pemain yang sedang MENAPAK di tangga —
      // penting karena footprint flight antar-lantai saling menumpuk (switchback bertingkat).
      // Tanpa cek ini, pas naik flight bawah & currentFloor pindah, flight di atasnya dikira
      // "kolong" lalu pemain disodok keluar -> jatuh. Hanya saat grounded (bukan pas jatuh).
      if (grounded) {
        let onStair = false;
        for (let k = 0; k < stairwells.length; k++) {
          const sw = stairwells[k];
          const xlo = Math.min(sw.x0, sw.x1) - 0.2, xhi = Math.max(sw.x0, sw.x1) + 0.2;
          const zlo = Math.min(sw.zBot, sw.zTop), zhi = Math.max(sw.zBot, sw.zTop);
          if (p.x < xlo || p.x > xhi || p.z < zlo || p.z > zhi) continue;
          if (Math.abs(feetY - stairSurfaceAt(sw, p.z)) <= 0.55) { onStair = true; break; }
        }
        if (!onStair) {
          for (let k = 0; k < stairwells.length; k++) {
            const sw = stairwells[k];
            const xlo = Math.min(sw.x0, sw.x1), xhi = Math.max(sw.x0, sw.x1);
            const zlo = Math.min(sw.zBot, sw.zTop), zhi = Math.max(sw.zBot, sw.zTop);
            if (p.x < xlo || p.x > xhi || p.z < zlo || p.z > zhi) continue;
            if (feetY < stairSurfaceAt(sw, p.z) - 0.35) {
              pushOutAABB(p, { minX: xlo, maxX: xhi, minZ: zlo, maxZ: zhi });
            }
          }
        }
      }
    }
  }

  // buka/tutup pintu kamar (animasi ayun + suara)
  function toggleRoomDoor(d) {
    d.open = !d.open;
    d.target = d.open ? (-d.side * 1.4) : 0;   // ayun masuk ke dalam kamar
    doorColliders[d.colId].open = d.open;
    if (window.GameAudio) {
      try { window.GameAudio.doorOpen(); } catch (e) {}  // bunyi pintu sama untuk buka & tutup
    }
  }

  function updateDoors(dt) {
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (d.floor !== currentFloor) continue;
      if (Math.abs(d.angle - d.target) > 0.002) {
        d.angle += (d.target - d.angle) * Math.min(1, dt * 7);
        d.pivot.rotation.y = d.angle;
      }
    }
  }

  // tinggi lantai di bawah pemain (mengikuti anak tangga / landing) + atur lantai aktif & visibilitas
  // GUARD: hanya ikuti tangga kalau ketinggian pemain frame sebelumnya dekat dengan
  // candidate-nya. Tanpa ini, pemain di lantai 1 yang lewat *di bawah* Flight B akan
  // ter-teleport naik ke Y tangga dan kelihatan kayak nabrak dinding tak kasat mata.
  // apakah (x,z) berada di atas lubang sumur tangga pada lantai f (slab-nya bolong)
  function inHole(f, x, z) {
    if (f < 1 || f > 3) return false;   // lubang sumur di lt2, lt3, dan atap (lt4)
    for (let i = 0; i < FLOOR_HOLES.length; i++) {
      const h = FLOOR_HOLES[i];
      if (x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1) return true;
    }
    return false;
  }
  function computeIndoorGround(p) {
    const prevFeetY = feetY;
    const STEP_TOL = 0.55;          // ~2.5 anak tangga; longgar buat naik mulus
    const STAIR_GX = 0.2;           // toleransi X di celah tengah antar-flight
    let gy = -Infinity;
    // lantai padat (kecuali yang berlubang di posisi ini -> pemain bisa jatuh)
    for (let f = 0; f < FLOORS; f++) {
      const fy = f * FLOOR_GAP;
      if (fy > prevFeetY + STEP_TOL) continue;        // jangan nyangkut ke lantai di atas kepala
      if (inHole(f, p.x, p.z)) continue;              // di atas lubang -> tidak ada lantai di sini
      if (fy > gy) gy = fy;
    }
    // permukaan anak tangga / bordes (ambil yang tertinggi tapi tak lebih dari STEP_TOL di atas kaki)
    // Tangga: tak perlu gating currentFloor — pembatas STEP_TOL (candidate <= kaki+tol)
    // sudah cukup mencegah "ke-teleport" ke flight di atas kepala, dan tanpa gating
    // perpindahan permukaan saat naik/turun jadi kontinu (tidak ada jitter pas ganti lantai).
    for (let i = 0; i < stairwells.length; i++) {
      const sw = stairwells[i];
      if (p.x < sw.x0 - STAIR_GX || p.x > sw.x1 + STAIR_GX) continue;
      const zlo = Math.min(sw.zBot, sw.zTop), zhi = Math.max(sw.zBot, sw.zTop);
      if (p.z < zlo || p.z > zhi) continue;
      const candidate = stairSurfaceAt(sw, p.z);
      if (candidate > prevFeetY + STEP_TOL) continue;
      if (candidate > gy) gy = candidate;
    }
    if (gy === -Infinity) gy = 0;   // jaring pengaman: dasar gedung
    // Flip lantai aktif (untuk HUD & logika) hanya terjadi setelah pemain naik
    // ≥85% Floor B. Sebelum itu pemain masih dianggap di lantai bawah, jadi HUD
    // tidak tiba-tiba lompat ke "LANTAI 2" pas di mid-landing.
    currentFloor = clamp(Math.floor(gy / FLOOR_GAP + 0.15), 0, FLOORS - 1);
    maybeTriggerLt3();
    // Visibilitas: lantai bawah selalu visible (lo dari posisi sekarang).
    // Lantai atas baru muncul setelah pemain sudah naik beberapa step (gy > 0.15·floor)
    // — supaya saat di lantai bawah pemain TIDAK lihat interior lantai atas, tapi
    // saat sudah di tangga, slab lantai atas tetap kelihatan sebagai langit-langit.
    const lo = clamp(Math.floor(gy / FLOOR_GAP + 0.02), 0, FLOORS - 1);
    const hi = clamp(Math.floor(gy / FLOOR_GAP + 0.85), 0, FLOORS - 1);
    for (let i = 0; i < floorGroups.length; i++) floorGroups[i].visible = (i >= lo && i <= hi);
    if (floorEl) floorEl.textContent = "LANTAI " + (currentFloor + 1) + " / " + FLOORS;
    return gy;
  }

  function flickerIndoorLights() {
    for (let i = 0; i < indoorLights.length; i++) {
      const o = indoorLights[i];
      if (o.broken) { o.pl.intensity = Math.random() < 0.04 ? 0.45 * Math.random() : 0; }
      else { o.pl.intensity = Math.max(0, o.base * (0.78 + Math.random() * 0.28) - (Math.random() < 0.02 ? 0.45 : 0)); }
    }
  }

  /* -------- TRANSISI: masuk gedung & pindah lantai -------- */
  function ensureFadeOverlay() {
    if (fadeEl) return;
    fadeEl = document.createElement("div");
    fadeEl.style.cssText = "position:fixed;inset:0;background:#000;opacity:0;" +
      "pointer-events:none;z-index:60;transition:opacity .5s ease;";
    document.body.appendChild(fadeEl);
  }
  function fadeTo(ms, cb) {
    ensureFadeOverlay();
    fadeEl.style.transition = "opacity " + ms + "ms ease";
    requestAnimationFrame(() => { fadeEl.style.opacity = "1"; });
    setTimeout(cb, ms + 30);
  }
  function fadeFrom(ms) {
    ensureFadeOverlay();
    fadeEl.style.transition = "opacity " + ms + "ms ease";
    requestAnimationFrame(() => { fadeEl.style.opacity = "0"; });
  }

  function enterBuilding() {
    if (mode === "indoor" || transitioning) return;
    transitioning = true;
    fadeTo(700, () => {
      try {
        // capture objek outdoor SEKALI saja (sebelum interior dibangun)
        if (!interiorBuilt) {
          outdoorObjs = scene.children.filter((o) => o !== controls.getObject());
          buildInterior();
        }
        if (outdoorObjs) outdoorObjs.forEach((o) => { o.visible = false; });
        if (interiorHemi) interiorHemi.visible = true;
        if (stairGroup) stairGroup.visible = true;   // tampilkan tangga saat di dalam
        scene.background = new THREE.Color(0x010103);
        scene.fog = new THREE.FogExp2(0x010103, 0.085);

        mode = "indoor";
        setFloor(0, true);

        if (window.GameAudio) {
          try { window.GameAudio.stopOutdoorMusic(500); } catch (e) {}
          try { window.GameAudio.rainDuck(true); } catch (e) {}     // hujan kependam tembok
        }
        if (objEl) { objEl.dataset.done = "0"; objEl.textContent = "Jelajahi asrama. Naik tangga di ujung lorong (E)."; objEl.style.color = "#cfc6b8"; }
        if (floorEl) floorEl.style.display = "block";
        scheduleIndoorWhisper();
        persistSave();
      } catch (err) {
        console.warn("[enterBuilding] transisi gagal:", err);
      } finally {
        // SELALU pulihkan tampilan & flag walau ada error di atas,
        // supaya layar tidak tinggal hitam dan pemain tidak terkunci.
        fadeFrom(950);
        setTimeout(() => { transitioning = false; }, 980);
      }
    });
  }

  function setFloor(f, reposition) {
    currentFloor = f;
    for (let i = 0; i < floorGroups.length; i++) floorGroups[i].visible = (i === f);
    if (reposition) {
      // muncul di dalam teras pintu utama, menghadap koridor
      camera.position.set(BAY_OUT - 2.2, f * FLOOR_GAP + 1.7, BAY_ZC);
      feetY = f * FLOOR_GAP;
      if (camera.rotation) camera.rotation.set(0, Math.PI / 2, 0);
    }
    if (floorEl) floorEl.textContent = "LANTAI " + (f + 1) + " / " + FLOORS;
    maybeTriggerLt3();   // pertama kali mencapai lantai 3 -> teriakan
    persistSave();
  }

  // Teriakan sekali saat pertama kali mencapai lantai 3 (per simpanan).
  // Dipanggil baik dari setFloor maupun dari computeIndoorGround (naik tangga),
  // karena currentFloor bisa berubah lewat dua jalur itu.
  function maybeTriggerLt3() {
    if (currentFloor === 2 && !lt3Triggered && !applyingSnapshot) {
      lt3Triggered = true;
      if (window.GameAudio) { try { window.GameAudio.screamLt3(); } catch (e) {} }
      persistSave();
    }
  }

  // buka pintu utama lalu keluar ke halaman
  function exitMainDoor() {
    if (transitioning) return;
    for (let i = 0; i < doors.length; i++) {
      if (doors[i].main) { doors[i].open = true; doors[i].target = doors[i].openAng; }
    }
    if (mainDoorColId >= 0) doorColliders[mainDoorColId].open = true;
    if (window.GameAudio) { try { window.GameAudio.doorOpen(); } catch (e) {} }
    setTimeout(exitBuilding, 700);
  }

  function exitBuilding() {
    if (mode !== "indoor" || transitioning) return;
    transitioning = true;
    fadeTo(650, () => {
      try {
        for (let i = 0; i < floorGroups.length; i++) floorGroups[i].visible = false;
        if (interiorHemi) interiorHemi.visible = false;
        if (stairGroup) stairGroup.visible = false;   // sembunyikan tangga saat di luar
        if (outdoorObjs) outdoorObjs.forEach((o) => { o.visible = true; });
        scene.background = new THREE.Color(0x05060a);
        scene.fog = new THREE.FogExp2(0x05060a, 0.055);
        mode = "outdoor";
        doorOpened = false;                       // boleh masuk lagi lewat pintu luar
        camera.position.set(0, 1.7, -17);
        feetY = 0;
        clearTimeout(indoorWhisperTimer);
        if (floorEl) floorEl.style.display = "none";
        if (objEl) { objEl.dataset.done = "0"; objEl.textContent = "Kau keluar lagi. Masuk lewat pintu utama (E)."; objEl.style.color = "#cfc6b8"; }
        if (window.GameAudio) {
          try { window.GameAudio.outdoorMusic(); } catch (e) {}
          try { window.GameAudio.rainDuck(false); } catch (e) {}    // hujan kembali normal
        }
        persistSave();
      } catch (err) {
        console.warn("[exitBuilding] transisi gagal:", err);
      } finally {
        fadeFrom(850);
        setTimeout(() => { transitioning = false; }, 880);
      }
    });
  }

  function scheduleIndoorWhisper() {
    clearTimeout(indoorWhisperTimer);
    indoorWhisperTimer = setTimeout(() => {
      if (mode === "indoor" && active && window.GameAudio) {
        try { (Math.random() < 0.28 ? window.GameAudio.sting : window.GameAudio.whisper)(); } catch (e) {}
      }
      scheduleIndoorWhisper();
    }, (9 + Math.random() * 12) * 1000);
  }

  window.Gameplay = { start: startWithSettings };
})();
