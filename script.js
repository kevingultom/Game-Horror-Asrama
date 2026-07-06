/* ===== PENUNGGU — Horror Game | Menu Logic + Procedural Audio ===== */

const SAVE_KEY = "penunggu_save";

/* ---------------- DUST PARTICLES ---------------- */
(function dust() {
  const canvas = document.getElementById("dust");
  if (!canvas) return; // partikel debu dimatikan
  const ctx = canvas.getContext("2d");
  let w, h, particles = [];

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
    const count = Math.floor((w * h) / 22000);
    particles = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.8 + 0.3,
      sx: (Math.random() - 0.5) * 0.25,
      sy: -(Math.random() * 0.35 + 0.05),
      a: Math.random() * 0.5 + 0.1,
    }));
  }
  window.addEventListener("resize", resize);
  resize();

  (function loop() {
    ctx.clearRect(0, 0, w, h);
    for (const p of particles) {
      p.x += p.sx; p.y += p.sy;
      if (p.y < -5) { p.y = h + 5; p.x = Math.random() * w; }
      if (p.x < -5) p.x = w + 5;
      if (p.x > w + 5) p.x = -5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(190,185,175,${p.a})`;
      ctx.fill();
    }
    requestAnimationFrame(loop);
  })();
})();

/* ---------------- PROCEDURAL HORROR AUDIO ---------------- *
 * Semua dibangkitkan via Web Audio API (tanpa file):
 *  drone bass berdenyut, angin, detak jantung, ketukan creepy,
 *  + SFX: teriakan, sting, bisikan, dentuman, riser.
 * Kalau ada assets/music.mp3, itu dipakai sebagai musik latar.
 * ----------------------------------------------------------- */
const GameAudio = (() => {
  let ctx, master, started = false, muted = false;
  let htmlAudio = null, usingFile = false, droneBuilt = false;
  let outdoorAudio = null, outdoorPlaying = false;
  let storyAudio = null;

  function ensureCtx() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
  }

  function init() {
    if (started) return;
    started = true;
    ensureCtx();
    if (ctx.state === "suspended") ctx.resume();

    htmlAudio = new window.Audio("assets/music.mp3");
    htmlAudio.loop = true;
    htmlAudio.volume = 0.5;
    htmlAudio.addEventListener("canplaythrough", () => {
      usingFile = true;
      if (!muted) htmlAudio.play().catch(buildDrone);
    }, { once: true });
    htmlAudio.addEventListener("error", buildDrone, { once: true });
    htmlAudio.load();
    setTimeout(() => { if (!usingFile) buildDrone(); }, 1500);
  }

  function buildDrone() {
    if (droneBuilt) return;
    droneBuilt = true;
    ensureCtx();

    [55, 58.5, 82.4].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 2 ? "triangle" : "sine";
      osc.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = 0.16;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07 + i * 0.03;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.1;
      lfo.connect(lfoGain).connect(g.gain);
      osc.connect(g).connect(master);
      osc.start(); lfo.start();
    });

    const bufSize = 2 * ctx.sampleRate;
    const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = noiseBuf; noise.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 320; bp.Q.value = 0.6;
    const ng = ctx.createGain(); ng.gain.value = 0.05;
    const wLfo = ctx.createOscillator(); wLfo.frequency.value = 0.05;
    const wLfoGain = ctx.createGain(); wLfoGain.gain.value = 0.035;
    wLfo.connect(wLfoGain).connect(ng.gain);
    noise.connect(bp).connect(ng).connect(master);
    noise.start(); wLfo.start();

    (function heartbeat() {
      if (!ctx) return;
      const t = ctx.currentTime;
      thump(t, 0.9); thump(t + 0.32, 0.6);
      setTimeout(heartbeat, (2.4 + Math.random() * 1.2) * 1000);
    })();
    function thump(time, vol) {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.setValueAtTime(60, time);
      o.frequency.exponentialRampToValueAtTime(28, time + 0.18);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.exponentialRampToValueAtTime(vol * 0.45, time + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.4);
      o.connect(g).connect(master); o.start(time); o.stop(time + 0.45);
    }
  }

  // ---- helper distorsi buat teriakan ----
  function makeDistortion(amount) {
    const n = 256, curve = new Float32Array(n), deg = Math.PI / 180;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  function noiseSource(dur) {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf; return src;
  }

  /* ---- SFX ---- */
  function blip(freq = 220, dur = 0.08, vol = 0.08) {
    ensureCtx(); if (muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
  }

  // teriakan menyeramkan
  function scream(dur = 1.4, vol = 0.45) {
    ensureCtx(); if (muted) return;
    const t = ctx.currentTime;
    const dist = ctx.createWaveShaper(); dist.curve = makeDistortion(50);
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 350;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.07);
    g.gain.setValueAtTime(vol, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    dist.connect(hp).connect(g).connect(master);

    [0, 18].forEach((det, i) => {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.detune.value = det;
      o.frequency.setValueAtTime(620 + i * 30, t);
      o.frequency.exponentialRampToValueAtTime(1150, t + 0.18);
      o.frequency.exponentialRampToValueAtTime(480, t + dur);
      const vib = ctx.createOscillator(); vib.frequency.value = 13 + i * 3;
      const vg = ctx.createGain(); vg.gain.value = 45;
      vib.connect(vg).connect(o.frequency);
      o.connect(dist); o.start(t); o.stop(t + dur + 0.1); vib.start(t); vib.stop(t + dur + 0.1);
    });
    // hembusan nafas
    const ns = noiseSource(dur); const nf = ctx.createBiquadFilter(); nf.type = "bandpass"; nf.frequency.value = 1400; nf.Q.value = 0.8;
    const ngn = ctx.createGain(); ngn.gain.value = vol * 0.4;
    ns.connect(nf).connect(ngn).connect(g); ns.start(t); ns.stop(t + dur);
  }

  // sting dissonant (kaget)
  function sting() {
    ensureCtx(); if (muted) return;
    const t = ctx.currentTime;
    [880, 932, 1245].forEach((f) => {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      o.connect(g).connect(master); o.start(t); o.stop(t + 1.2);
    });
  }

  // bisikan
  function whisper() {
    ensureCtx(); if (muted) return;
    const t = ctx.currentTime;
    for (let k = 0; k < 3; k++) {
      const start = t + k * 0.4 + Math.random() * 0.2;
      const dur = 0.25 + Math.random() * 0.2;
      const ns = noiseSource(dur);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass";
      bp.frequency.value = 1600 + Math.random() * 1400; bp.Q.value = 5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.06, start + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      ns.connect(bp).connect(g).connect(master); ns.start(start); ns.stop(start + dur);
    }
  }

  // dentuman rendah
  function boom() {
    ensureCtx(); if (muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.85);
  }

  // riser tegang
  function riser(dur = 3) {
    ensureCtx(); if (muted) return;
    const t = ctx.currentTime;
    const ns = noiseSource(dur);
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 4;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(4000, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.14, t + dur * 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    ns.connect(bp).connect(g).connect(master); ns.start(t); ns.stop(t + dur);
  }

  // langkah kaki (thud rendah + 'klop' tengah biar nembus musik/hujan)
  function footstep(vol = 0.55) {
    ensureCtx(); if (muted) return;
    const t = ctx.currentTime;

    // lapisan 1: thud rendah (bass impact)
    const src1 = noiseSource(0.18);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 360 + Math.random() * 120; lp.Q.value = 0.9;
    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, t);
    g1.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    src1.connect(lp).connect(g1).connect(master);
    src1.start(t); src1.stop(t + 0.2);

    // lapisan 2: bandpass tengah (klop sepatu) — biar telinga dapat 'tik'-nya
    const src2 = noiseSource(0.09);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.frequency.value = 1400 + Math.random() * 600; bp.Q.value = 1.4;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(vol * 0.55, t + 0.004);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src2.connect(bp).connect(g2).connect(master);
    src2.start(t); src2.stop(t + 0.1);
  }

  // bed hujan kontinu (noise tersaring) — dipakai saat gameplay
  let rainBuilt = false;
  let rainGainNode = null, rainLPFNode = null;
  const RAIN_VOL_OUT = 0.085, RAIN_VOL_IN = 0.018;
  const RAIN_LP_OUT = 7200, RAIN_LP_IN = 1400;
  function rainBed() {
    if (rainBuilt) return; rainBuilt = true; ensureCtx();
    const bufSize = 2 * ctx.sampleRate;
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 850;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = RAIN_LP_OUT;
    const g = ctx.createGain(); g.gain.value = RAIN_VOL_OUT;
    // gemuruh hujan naik-turun pelan
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.03;
    lfo.connect(lfoG).connect(g.gain);
    src.connect(hp).connect(lp).connect(g).connect(master); src.start(); lfo.start();
    rainGainNode = g; rainLPFNode = lp;
  }
  // Pindah ke indoor / outdoor: redam volume + lowpass cutoff biar hujan terdengar
  // kependam tembok saat di dalam gedung.
  function rainDuck(indoor) {
    if (!ctx) return;
    const t = ctx.currentTime, fade = 0.9;
    const tgtG = indoor ? RAIN_VOL_IN : RAIN_VOL_OUT;
    const tgtLP = indoor ? RAIN_LP_IN : RAIN_LP_OUT;
    if (rainGainNode) {
      const g = rainGainNode.gain;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(tgtG, t + fade);
    }
    if (rainLPFNode) {
      const f = rainLPFNode.frequency;
      f.cancelScheduledValues(t); f.setValueAtTime(f.value, t); f.linearRampToValueAtTime(tgtLP, t + fade);
    }
  }

  // musik latar saat masih di luar gedung (piano horror, loop)
  const OUTDOOR_VOL = 0.55;
  function outdoorMusic() {
    if (!outdoorAudio) {
      outdoorAudio = new window.Audio("assets/sound/scary-background-music.mp3");
      outdoorAudio.loop = true;
      outdoorAudio.volume = muted ? 0 : OUTDOOR_VOL;
      outdoorAudio.addEventListener("error", () => {
        console.warn("[GameAudio] gagal load musik outdoor:", outdoorAudio.error);
      }, { once: true });
    }
    outdoorAudio.volume = muted ? 0 : OUTDOOR_VOL;
    if (outdoorAudio.paused) {
      outdoorAudio.play()
        .then(() => { outdoorPlaying = true; })
        .catch((err) => {
          outdoorPlaying = false;
          console.warn("[GameAudio] play() ditolak:", err);
        });
    } else {
      outdoorPlaying = true;
    }
  }

  // pause musik horror (dipakai saat masuk alur cerita)
  function pauseOutdoorMusic() {
    if (outdoorAudio && !outdoorAudio.paused) {
      try { outdoorAudio.pause(); } catch (e) {}
      outdoorPlaying = false;
    }
  }

  // musik alur cerita (sad piano, loop)
  const STORY_VOL = 0.5;
  function storyMusic() {
    if (!storyAudio) {
      storyAudio = new window.Audio("assets/sound/sad_song.mp3");
      storyAudio.loop = true;
      storyAudio.volume = muted ? 0 : STORY_VOL;
      storyAudio.addEventListener("error", () => {
        console.warn("[GameAudio] gagal load sad_song:", storyAudio.error);
      }, { once: true });
    }
    storyAudio.volume = muted ? 0 : STORY_VOL;
    if (storyAudio.paused) {
      storyAudio.play().catch((err) => console.warn("[GameAudio] storyMusic play() ditolak:", err));
    }
  }

  function stopStoryMusic(fadeMs) {
    if (!storyAudio || storyAudio.paused) return;
    const dur = fadeMs || 700;
    const startVol = storyAudio.volume, steps = 18, iv = dur / steps;
    let i = 0;
    const t = setInterval(() => {
      i++;
      if (!storyAudio) { clearInterval(t); return; }
      storyAudio.volume = Math.max(0, startVol * (1 - i / steps));
      if (i >= steps) {
        clearInterval(t);
        try { storyAudio.pause(); storyAudio.currentTime = 0; } catch (e) {}
        storyAudio.volume = startVol;
      }
    }, iv);
  }

  // efek petir (one-shot)
  let thunderAudio = null;
  function thunder(vol) {
    try {
      const a = (thunderAudio && thunderAudio.paused) ? thunderAudio : new window.Audio("assets/sound/thunder.wav");
      thunderAudio = a;
      a.volume = muted ? 0 : (vol != null ? vol : 0.85);
      a.currentTime = 0;
      a.play().catch((err) => console.warn("[GameAudio] thunder play() ditolak:", err));
    } catch (e) {}
  }

  // teriakan wanita dari file (one-shot)
  let screamFileAudio = null;
  function womanScream(vol) {
    try {
      const a = screamFileAudio || new window.Audio("assets/sound/woman_scraming.wav");
      screamFileAudio = a;
      a.volume = muted ? 0 : (vol != null ? vol : 0.9);
      a.currentTime = 0;
      a.play().catch((err) => console.warn("[GameAudio] womanScream play() ditolak:", err));
    } catch (e) {}
  }

  // helper one-shot generic
  function oneShot(path, vol) {
    try {
      const a = new window.Audio(path);
      a.volume = muted ? 0 : (vol != null ? vol : 0.85);
      a.play().catch((err) => console.warn("[GameAudio] oneShot ditolak:", path, err));
      return a;
    } catch (e) { return null; }
  }
  function keyPickup() { return oneShot("assets/sound/key.wav", 0.85); }
  function doorLocked() { return oneShot("assets/sound/door_locked.wav", 0.9); }
  function doorOpen() { return oneShot("assets/sound/door_open.wav", 0.9); }
  // teriakan saat pertama kali sampai lantai 3
  let screamLt3Audio = null;
  function screamLt3(vol) {
    try {
      const a = screamLt3Audio || new window.Audio("assets/sound/scream_lt3.mp3");
      screamLt3Audio = a;
      a.volume = muted ? 0 : (vol != null ? vol : 0.95);
      a.currentTime = 0;
      a.play().catch((err) => console.warn("[GameAudio] screamLt3 play() ditolak:", err));
    } catch (e) {}
  }

  // suara lompat (tekan spasi)
  let jumpAudio = null;
  function jump(vol) {
    try {
      const a = jumpAudio || new window.Audio("assets/sound/jumping.mp3");
      jumpAudio = a;
      a.volume = muted ? 0 : (vol != null ? vol : 0.7);
      a.currentTime = 0;
      a.play().catch((err) => console.warn("[GameAudio] jump play() ditolak:", err));
    } catch (e) {}
  }

  function stopOutdoorMusic(fadeMs) {
    if (!outdoorAudio || !outdoorPlaying) { outdoorPlaying = false; return; }
    const dur = fadeMs || 800;
    const start = outdoorAudio.volume, steps = 20, iv = dur / steps;
    let i = 0;
    const t = setInterval(() => {
      i++;
      if (!outdoorAudio) { clearInterval(t); return; }
      outdoorAudio.volume = Math.max(0, start * (1 - i / steps));
      if (i >= steps) {
        clearInterval(t);
        try { outdoorAudio.pause(); outdoorAudio.currentTime = 0; } catch (e) { }
        outdoorAudio.volume = start;
        outdoorPlaying = false;
      }
    }, iv);
  }

  function toggleMute() {
    muted = !muted;
    if (usingFile && htmlAudio) { if (muted) htmlAudio.pause(); else htmlAudio.play().catch(() => { }); }
    if (outdoorAudio) outdoorAudio.volume = muted ? 0 : OUTDOOR_VOL;
    if (storyAudio) storyAudio.volume = muted ? 0 : STORY_VOL;
    if (master) master.gain.value = muted ? 0 : 0.5;
    if (ctx && ctx.state === "suspended" && !muted) ctx.resume();
    return muted;
  }

  return { init, toggleMute, blip, scream, sting, whisper, boom, riser, footstep, rainBed, rainDuck,
    outdoorMusic, stopOutdoorMusic, pauseOutdoorMusic,
    storyMusic, stopStoryMusic, thunder, womanScream,
    keyPickup, doorLocked, doorOpen, screamLt3, jump,
    isMuted: () => muted };
})();
window.GameAudio = GameAudio;

/* ---------------- MENU LOGIC ---------------- */
const enterScreen = document.getElementById("enter-screen");
const enterBtn = document.getElementById("enter-btn");
const menu = document.getElementById("menu");
const btnContinue = document.getElementById("btn-continue");
const continueSub = document.getElementById("continue-sub");
const btnNew = document.getElementById("btn-new");
const btnExit = document.getElementById("btn-exit");
const soundToggle = document.getElementById("sound-toggle");
const soundIcon = document.getElementById("sound-icon");
const exitScreen = document.getElementById("exit-screen");

function refreshContinue() {
  const save = localStorage.getItem(SAVE_KEY);
  if (save) {
    btnContinue.disabled = false;
    try {
      const data = JSON.parse(save);
      continueSub.textContent = data.chapter ? `bab: ${data.chapter}` : "lanjut bermain";
    } catch { continueSub.textContent = "lanjut bermain"; }
  } else {
    btnContinue.disabled = true;
    continueSub.textContent = "tidak ada simpanan";
  }
}
refreshContinue();

/* ---------------- AUTO-RESUME SAAT REFRESH ----------------
 * Kalau ada simpanan yang sudah masuk gameplay (bukan cuma intro selesai),
 * skip layar masuk + menu utama -> langsung ke layar "KLIK UNTUK LANJUT".
 * Tujuan: refresh halaman tidak melempar pemain ke awal.
 * --------------------------------------------------------- */
function hasResumableSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    return !!(data && data.inGameplay && data.state);
  } catch { return false; }
}

function autoResumeIfAny() {
  if (!hasResumableSave()) return;
  // sembunyikan layar masuk & menu, langsung tampilkan gameplay overlay
  if (enterScreen) enterScreen.classList.add("hidden");
  if (menu) menu.classList.add("hidden");
  const gp = document.getElementById("gameplay");
  if (gp) gp.classList.remove("hidden");
  // jalankan Gameplay dalam mode resume (overlay "KLIK UNTUK LANJUT" akan muncul)
  if (window.Gameplay) {
    try { window.Gameplay.start({ resume: true }); } catch (e) { console.warn("[resume] gagal:", e); }
  }
}
// jalankan setelah Story/Gameplay sempat memuat dirinya (script-nya di-load setelah ini)
window.addEventListener("DOMContentLoaded", () => setTimeout(autoResumeIfAny, 0));

function enterGame() {
  GameAudio.init();
  try { GameAudio.outdoorMusic(); } catch (e) {} // musik horror utama mulai dari sini
  enterScreen.style.opacity = "0";
  setTimeout(() => {
    enterScreen.classList.add("hidden");
    menu.classList.remove("hidden");
  }, 1400);
}
enterBtn.addEventListener("click", enterGame);

[btnContinue, btnNew, btnExit].forEach((b) => {
  b.addEventListener("mouseenter", () => { if (!b.disabled) GameAudio.blip(160, 0.06, 0.05); });
});

// PERMAINAN BARU -> mulai cutscene intro
btnNew.addEventListener("click", () => {
  // bersihkan simpanan lama biar resume tidak melempar balik ke posisi lama
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  refreshContinue();
  // hentikan musik horror, pindah ke sad_song untuk alur cerita
  try { GameAudio.pauseOutdoorMusic(); } catch (e) {}
  try { GameAudio.storyMusic(); } catch (e) {}
  menu.classList.add("hidden");
  if (window.Story) window.Story.start();
});

// LANJUTKAN
btnContinue.addEventListener("click", () => {
  if (btnContinue.disabled) return;
  GameAudio.blip(140, 0.12, 0.1);
  const gp = document.getElementById("gameplay");
  menu.classList.add("hidden");
  if (gp) gp.classList.remove("hidden");
  // ada state gameplay tersimpan? -> resume; kalau cuma intro selesai -> mulai biasa
  const resumable = hasResumableSave();
  if (window.Gameplay) window.Gameplay.start(resumable ? { resume: true } : {});
});

// KELUAR
btnExit.addEventListener("click", () => {
  GameAudio.boom();
  exitScreen.classList.remove("hidden");
  requestAnimationFrame(() => exitScreen.classList.add("show"));
  setTimeout(() => { window.open("", "_self"); window.close(); }, 2200);
});

// SOUND TOGGLE
soundToggle.addEventListener("click", () => {
  const muted = GameAudio.toggleMute();
  soundToggle.classList.toggle("muted", muted);
  soundIcon.textContent = muted ? "🔇" : "♪";
});

// Keyboard: Enter di layar masuk
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !enterScreen.classList.contains("hidden")) enterGame();
});
