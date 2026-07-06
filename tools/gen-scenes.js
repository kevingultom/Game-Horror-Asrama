/* ===== PENUNGGU — Generator ilustrasi adegan (SVG) =====
 * Jalankan: node tools/gen-scenes.js
 * Output: assets/scenes/*.svg  (panel gambar statis per bagian cerita)
 */
const fs = require("fs");
const path = require("path");
const OUT = path.join(__dirname, "..", "assets", "scenes");
fs.mkdirSync(OUT, { recursive: true });

const W = 1600, H = 900;

/* ---------- helper umum ---------- */
const wrap = (defs, body) =>
`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>${defs}</defs>
${body}
</svg>`;

const vignette = (cx = .5, cy = .42, soft = .55, dark = .94) =>
  `<rect width="${W}" height="${H}" fill="url(#__vig)"/>`;
const vigDef =
  `<radialGradient id="__vig" cx=".5" cy=".42" r=".72"><stop offset=".5" stop-color="rgba(0,0,0,0)"/><stop offset="1" stop-color="rgba(0,0,0,.93)"/></radialGradient>`;
const grainOverlay =
  `<rect width="${W}" height="${H}" fill="rgba(10,10,12,0.06)"/>`;

const fogBottom = (color = "150,155,170", amt = .22) =>
  `<rect width="${W}" height="${H}" fill="url(#__fog)"/>`;
const fogDef = (color = "150,155,170", amt = .22) =>
  `<radialGradient id="__fog" cx=".5" cy="1.02" r=".9"><stop offset="0" stop-color="rgba(${color},${amt})"/><stop offset=".6" stop-color="rgba(${color},${amt*0.4})"/><stop offset="1" stop-color="rgba(${color},0)"/></radialGradient>`;

function moon(cx, cy, r, halo = true) {
  return `${halo ? `<circle cx="${cx}" cy="${cy}" r="${r*2.6}" fill="url(#__moonHalo)"/>` : ""}
<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#__moonG)"/>
<circle cx="${cx-r*0.3}" cy="${cy-r*0.2}" r="${r*0.16}" fill="rgba(150,145,135,.4)"/>
<circle cx="${cx+r*0.32}" cy="${cy+r*0.25}" r="${r*0.1}" fill="rgba(150,145,135,.35)"/>`;
}
const moonDefs =
  `<radialGradient id="__moonG" cx=".42" cy=".4" r=".62"><stop offset="0" stop-color="#f5f2e9"/><stop offset=".7" stop-color="#d2ccba"/><stop offset="1" stop-color="#a7a190"/></radialGradient>
<radialGradient id="__moonHalo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(220,225,238,.32)"/><stop offset="1" stop-color="rgba(220,225,238,0)"/></radialGradient>`;

function treeline(y, color = "#05060a") {
  let d = `M0 ${y+90}`;
  let x = 0;
  while (x < W) {
    const peak = y - (20 + Math.abs(Math.sin(x * 0.013)) * 70);
    d += ` Q${x+40} ${peak} ${x+80} ${y+10}`;
    x += 80;
  }
  d += ` L${W} ${y+90} L0 ${y+90} Z`;
  return `<path d="${d}" fill="${color}"/>`;
}

// fasad jendela
function windows(x, y, w, h, cols, rows, mode) {
  const cw = w / cols, ch = h / rows, px = cw * 0.24, py = ch * 0.18;
  let s = "";
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const wx = x + c * cw + px, wy = y + r * ch + py, ww = cw - 2 * px, wh = ch - 2 * py;
    if (mode === "alive") {
      const lit = Math.random() < 0.7;
      const cold = lit && Math.random() < 0.18;
      const fill = lit ? (cold ? "url(#__winCold)" : "url(#__winWarm)") : "#0a0a12";
      s += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="${ww.toFixed(0)}" height="${wh.toFixed(0)}" fill="${fill}" stroke="#05050a" stroke-width="3"/>`;
      if (lit && Math.random() < 0.4) {
        const fw = ww * 0.34, fx = wx + ww / 2 - fw / 2;
        s += `<rect x="${fx.toFixed(0)}" y="${(wy+wh*0.32).toFixed(0)}" width="${fw.toFixed(0)}" height="${(wh*0.68).toFixed(0)}" rx="${(fw*0.4).toFixed(0)}" fill="#120c08"/>`;
      }
    } else {
      const broken = Math.random() < 0.45;
      s += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="${ww.toFixed(0)}" height="${wh.toFixed(0)}" fill="#040406" stroke="#0a0a0d" stroke-width="3"/>`;
      if (broken)
        s += `<path d="M${wx.toFixed(0)} ${wy.toFixed(0)} L${(wx+ww*0.6).toFixed(0)} ${(wy+wh*0.5).toFixed(0)} L${(wx+ww).toFixed(0)} ${(wy+wh*0.2).toFixed(0)}" fill="none" stroke="#16161c" stroke-width="2"/>`;
    }
    // mullion
    s += `<line x1="${(wx+ww/2).toFixed(0)}" y1="${wy.toFixed(0)}" x2="${(wx+ww/2).toFixed(0)}" y2="${(wy+wh).toFixed(0)}" stroke="#05050a" stroke-width="2"/>`;
    s += `<line x1="${wx.toFixed(0)}" y1="${(wy+wh/2).toFixed(0)}" x2="${(wx+ww).toFixed(0)}" y2="${(wy+wh/2).toFixed(0)}" stroke="#05050a" stroke-width="2"/>`;
  }
  return s;
}

/* silhouette cewek (gaun, rambut panjang) dengan rim-light */
function girl(cx, baseY, scale = 1, pose = "stand", rim = "rgba(120,165,215,.5)") {
  const s = scale;
  const t = `translate(${cx} ${baseY}) scale(${s})`;
  if (pose === "sit") {
    return `<g transform="${t}">
      <path d="M-32 -110 Q-44 -40 -30 6 L34 6 Q48 -40 36 -110 Q30 -150 0 -148 Q-30 -150 -32 -110Z" fill="#070709"/>
      <path d="M-44 4 Q-50 -64 0 -78 Q50 -64 44 4Z" fill="#1a1422"/>
      <path d="M-36 -34 Q-6 -60 0 -60 Q6 -60 36 -34 L30 -16 Q0 -44 -30 -16Z" fill="#120d18"/>
      <ellipse cx="0" cy="-104" rx="22" ry="25" fill="#15111d"/>
      <path d="M44 4 Q50 -64 30 -82" fill="none" stroke="${rim}" stroke-width="3"/>
    </g>`;
  }
  // stand
  return `<g transform="${t}">
    <path d="M-26 -176 Q-38 -90 -24 -8 L28 -8 Q42 -90 30 -176 Q26 -214 0 -212 Q-24 -214 -26 -176Z" fill="#070709"/>
    <rect x="-12" y="0" width="11" height="84" rx="4" fill="#0c0b11"/>
    <rect x="3" y="0" width="11" height="84" rx="4" fill="#0c0b11"/>
    <path d="M-30 -150 Q-26 -160 0 -160 Q26 -160 30 -150 L42 18 Q26 34 0 34 Q-26 34 -42 18Z" fill="#1a1422"/>
    <path d="M-28 -144 Q-44 -70 -40 12 L-30 12 Q-30 -70 -20 -140Z" fill="#15101f"/>
    <path d="M28 -144 Q44 -70 40 12 L30 12 Q30 -70 20 -140Z" fill="#15101f"/>
    <ellipse cx="0" cy="-180" rx="22" ry="26" fill="#181320"/>
    <path d="M42 18 Q44 -70 30 -150" fill="none" stroke="${rim}" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M30 -176 Q40 -90 30 -8" fill="none" stroke="${rim}" stroke-width="2" opacity=".7"/>
  </g>`;
}

/* ===================== ADEGAN ===================== */
const scenes = {};

// 0 — TITLE (gedung malam, bulan, 1 jendela merah, kabut)
scenes.s0_title = wrap(
  `${moonDefs}${vigDef}${fogDef("120,130,150",.2)}
   <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070912"/><stop offset=".55" stop-color="#0b0d18"/><stop offset="1" stop-color="#080710"/></linearGradient>
   <linearGradient id="bl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16161e"/><stop offset="1" stop-color="#090910"/></linearGradient>
   <radialGradient id="redG" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#7a1414"/><stop offset="1" stop-color="#1c0404"/></radialGradient>`,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>
   ${moon(1200, 200, 96)}
   <ellipse cx="1120" cy="215" rx="300" ry="36" fill="rgba(9,11,20,.6)"/>
   <ellipse cx="1360" cy="255" rx="220" ry="26" fill="rgba(9,11,20,.5)"/>
   ${treeline(660)}
   <rect x="520" y="252" width="560" height="468" fill="url(#bl)"/>
   <rect x="498" y="230" width="604" height="30" fill="#0c0c14"/>
   <polygon points="498,230 800,196 1102,230" fill="#0a0a12"/>
   ${windows(540, 280, 520, 360, 5, 4, "dead")}
   <rect x="770" y="300" width="64" height="80" fill="url(#redG)" stroke="#05050a" stroke-width="3"/>
   <rect x="760" y="640" width="80" height="80" fill="#050406" stroke="#0a0a10" stroke-width="3"/>
   ${fogBottom()}
   ${vignette()}${grainOverlay}`
);

// 1 — GEDUNG HIDUP (senja hangat, jendela menyala, ramai)
scenes.s1_alive = wrap(
  `${moonDefs}${vigDef}${fogDef("210,170,120",.16)}
   <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#241318"/><stop offset=".4" stop-color="#3a2118"/><stop offset=".7" stop-color="#241612"/><stop offset="1" stop-color="#120c0c"/></linearGradient>
   <linearGradient id="bl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#211c22"/><stop offset="1" stop-color="#130f14"/></linearGradient>
   <radialGradient id="__winWarm" cx=".5" cy=".55" r=".7"><stop offset="0" stop-color="#ffd98a"/><stop offset=".7" stop-color="#c8902f"/><stop offset="1" stop-color="#7a5414"/></radialGradient>
   <radialGradient id="__winCold" cx=".5" cy=".55" r=".7"><stop offset="0" stop-color="#a9bce0"/><stop offset="1" stop-color="#4a5c84"/></radialGradient>
   <radialGradient id="sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(255,180,90,.5)"/><stop offset="1" stop-color="rgba(255,180,90,0)"/></radialGradient>`,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>
   <circle cx="300" cy="300" r="360" fill="url(#sun)"/>
   ${treeline(680, "#0c0805")}
   <rect x="500" y="232" width="600" height="500" fill="url(#bl)"/>
   <rect x="478" y="208" width="644" height="32" fill="#15101a"/>
   <polygon points="478,208 800,168 1122,208" fill="#120c16"/>
   <rect x="690" y="150" width="220" height="26" rx="4" fill="rgba(12,8,10,.8)" stroke="rgba(150,120,80,.4)" stroke-width="1.5"/>
   ${windows(520, 262, 560, 420, 5, 5, "alive")}
   <rect x="740" y="652" width="120" height="80" fill="#1a0f08"/>
   <rect x="752" y="664" width="96" height="68" fill="url(#__winWarm)" opacity=".85"/>
   ${fogBottom("210,170,120",.16)}
   ${vignette()}${grainOverlay}`
);

// helper interior kamar
function room(opts) {
  const moonlight = `<polygon points="210,250 470,250 560,640 150,640" fill="url(#moonCone)"/>`;
  return `<rect width="${W}" height="${H}" fill="#070611"/>
   <rect x="120" y="90" width="1360" height="560" fill="url(#wall)"/>
   <ellipse cx="380" cy="180" rx="220" ry="150" fill="rgba(30,22,14,.55)"/>
   <ellipse cx="1180" cy="560" rx="240" ry="120" fill="rgba(18,26,18,.5)"/>
   <rect x="0" y="640" width="${W}" height="260" fill="url(#floor)"/>
   <rect x="210" y="190" width="240" height="320" fill="url(#window)" stroke="#0a0706" stroke-width="14"/>
   <line x1="330" y1="190" x2="330" y2="510" stroke="#0a0706" stroke-width="12"/>
   <line x1="210" y1="350" x2="450" y2="350" stroke="#0a0706" stroke-width="12"/>
   ${opts.moon ? moonlight : ""}
   <line x1="900" y1="90" x2="900" y2="250" stroke="#000" stroke-width="4"/>
   <ellipse cx="900" cy="262" rx="22" ry="30" fill="url(#bulb)"/>
   <polygon points="900,260 1080,650 720,650" fill="url(#bulbCone)"/>
   <rect x="1150" y="540" width="300" height="120" rx="6" fill="#241a12"/>
   <rect x="1160" y="490" width="120" height="60" rx="8" fill="#3a2e22"/>
   <rect x="1430" y="560" width="120" height="100" fill="#1a130d"/>
   <rect x="1040" y="250" width="150" height="320" fill="#100b07" stroke="#000" stroke-width="6"/>
   ${opts.figure || ""}`;
}
const roomDefs =
  `<linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d1812"/><stop offset=".6" stop-color="#141009"/><stop offset="1" stop-color="#0c0a07"/></linearGradient>
   <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e0a07"/><stop offset="1" stop-color="#050302"/></linearGradient>
   <linearGradient id="window" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3a5e"/><stop offset="1" stop-color="#0e1626"/></linearGradient>
   <linearGradient id="moonCone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(150,178,228,.22)"/><stop offset="1" stop-color="rgba(150,178,228,0)"/></linearGradient>
   <radialGradient id="bulb" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="#ffe9a8"/><stop offset="1" stop-color="#6e5016"/></radialGradient>
   <radialGradient id="bulbCone" cx=".5" cy="0" r="1"><stop offset="0" stop-color="rgba(255,214,140,.18)"/><stop offset=".7" stop-color="rgba(255,214,140,0)"/></radialGradient>`;

// 2 — MAYA SENDIRI (di jendela)
scenes.s2_maya = wrap(
  `${vigDef}${fogDef("90,110,150",.12)}${roomDefs}`,
  `${room({ moon: true, figure: girl(330, 640, 1.15, "stand") })}
   ${fogBottom("70,90,130",.1)}${vignette()}${grainOverlay}`
);

// 3 — PERUNDUNGAN (lorong)
scenes.s3_bully = wrap(
  `${vigDef}${fogDef("70,80,110",.14)}
   <linearGradient id="hall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0a0f"/><stop offset=".5" stop-color="#1b1a26"/><stop offset="1" stop-color="#08080c"/></linearGradient>
   <linearGradient id="floorH" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e0c0a"/><stop offset="1" stop-color="#050403"/></linearGradient>
   <radialGradient id="lamp" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(190,205,235,.5)"/><stop offset="1" stop-color="rgba(190,205,235,0)"/></radialGradient>`,
  `<rect width="${W}" height="${H}" fill="#08080c"/>
   <polygon points="0,0 ${W},0 ${W},${H} 0,${H}" fill="url(#hall)"/>
   <polygon points="380,150 1220,150 1040,640 560,640" fill="#0c0c14"/>
   <polygon points="560,640 1040,640 1600,900 0,900" fill="url(#floorH)"/>
   <polygon points="380,150 560,640 0,900 0,0" fill="#0a0a10"/>
   <polygon points="1220,150 1040,640 1600,900 1600,0" fill="#0a0a10"/>
   <ellipse cx="800" cy="210" rx="120" ry="30" fill="url(#lamp)"/>
   <rect x="770" y="200" width="60" height="6" fill="#cdd6e0"/>
   <ellipse cx="800" cy="420" rx="200" ry="46" fill="url(#lamp)"/>
   <rect x="745" y="410" width="110" height="7" fill="#cdd6e0"/>
   <text x="800" y="330" text-anchor="middle" font-family="Georgia, serif" font-size="64" font-weight="bold" fill="rgba(150,12,12,.82)" transform="rotate(-4 800 330)" style="letter-spacing:6px">PERGI KAU</text>
   <g transform="translate(360 470) scale(1.5)">
     <path d="M-50 -120 Q-58 -50 -50 18 L-14 18 Q-6 -50 -14 -120 Q-17 -150 -32 -152 Q-47 -150 -50 -120Z" fill="#070709"/>
     <path d="M-46 -88 Q-40 -96 -32 -96 Q-24 -96 -18 -88 L-10 20 Q-32 30 -54 20Z" fill="#0f0b15"/>
     <ellipse cx="-32" cy="-124" rx="16" ry="18" fill="#0f0b15"/>
     <path d="M40 -110 Q32 -50 40 16 L72 16 Q80 -50 72 -110 Q69 -138 56 -140 Q43 -138 40 -110Z" fill="#060608"/>
     <ellipse cx="56" cy="-114" rx="15" ry="17" fill="#0d0913"/>
     <path d="M70 -64 L150 -96" stroke="#0d0913" stroke-width="11" stroke-linecap="round"/>
   </g>
   ${girl(1180, 560, 0.62, "stand", "rgba(110,150,200,.4)")}
   ${fogBottom("60,70,100",.14)}${vignette(.5,.5)}${grainOverlay}`
);

// 4 — MAYA HANCUR (duduk di pojok)
scenes.s4_alone = wrap(
  `${vigDef}${fogDef("60,70,100",.1)}${roomDefs}
   <radialGradient id="phone" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(120,160,210,.5)"/><stop offset="1" stop-color="rgba(120,160,210,0)"/></radialGradient>`,
  `${room({ moon: true, figure: `<ellipse cx="360" cy="700" rx="120" ry="50" fill="url(#phone)"/>${girl(360, 700, 1.05, "sit")}` })}
   ${fogBottom("50,60,90",.1)}${vignette(.32,.6)}${grainOverlay}`
);

// 5 — MALAM KEJADIAN (badai, kilat, kamar gelap)
scenes.s5_night = wrap(
  `${vigDef}${fogDef("120,130,150",.12)}${roomDefs}
   <linearGradient id="rain" x1="0" y1="0" x2=".15" y2="1"><stop offset="0" stop-color="rgba(180,190,210,0)"/><stop offset=".5" stop-color="rgba(180,190,210,.22)"/><stop offset="1" stop-color="rgba(180,190,210,0)"/></linearGradient>
   <radialGradient id="flash" cx=".3" cy=".25" r=".8"><stop offset="0" stop-color="rgba(180,195,220,.4)"/><stop offset="1" stop-color="rgba(180,195,220,0)"/></radialGradient>`,
  `${room({ moon: true, figure: girl(330, 640, 1.12, "stand", "rgba(150,170,210,.45)") })}
   <rect x="210" y="190" width="240" height="320" fill="rgba(140,160,200,.10)"/>
   <g opacity=".5">${Array.from({length:60},(_,i)=>`<line x1="${(i*34)%1700-40}" y1="${(i*53)%900-60}" x2="${(i*34)%1700-90}" y2="${(i*53)%900+90}" stroke="rgba(190,200,220,.5)" stroke-width="2"/>`).join("")}</g>
   <rect width="${W}" height="${H}" fill="url(#flash)"/>
   <rect width="${W}" height="${H}" fill="rgba(60,6,6,.18)"/>
   ${vignette(.45,.42)}${grainOverlay}`
);

// 6 — HANTU (Kuntilanak)
scenes.s6_ghost = wrap(
  `${vigDef}${fogDef("150,165,185",.16)}
   <radialGradient id="bg" cx=".5" cy=".34" r=".7"><stop offset="0" stop-color="#0f1218"/><stop offset="1" stop-color="#000"/></radialGradient>
   <linearGradient id="ghD" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(228,235,241,.62)"/><stop offset=".55" stop-color="rgba(198,210,221,.34)"/><stop offset="1" stop-color="rgba(180,196,212,0)"/></linearGradient>
   <radialGradient id="ghFace" cx=".5" cy=".42" r=".62"><stop offset="0" stop-color="#e2e7ec"/><stop offset=".7" stop-color="#aab4bd"/><stop offset="1" stop-color="#76828c"/></radialGradient>
   <radialGradient id="ghHalo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(170,200,225,.3)"/><stop offset="1" stop-color="rgba(170,200,225,0)"/></radialGradient>`,
  `<rect width="${W}" height="${H}" fill="url(#bg)"/>
   <ellipse cx="800" cy="420" rx="420" ry="460" fill="url(#ghHalo)"/>
   <g transform="translate(800 130) scale(2.05)">
     <path d="M0 -10 C39 -8 49 62 51 124 L62 230 Q43 208 26 232 Q10 208 0 234 Q-10 208 -26 232 Q-43 208 -62 230 L-51 124 C-49 62 -39 -8 0 -10Z" fill="url(#ghD)"/>
     <path d="M-30 42 Q-59 124 -63 174 Q-65 188 -56 186 Q-47 150 -18 74Z" fill="url(#ghD)"/>
     <path d="M30 42 Q59 124 63 174 Q65 188 56 186 Q47 150 18 74Z" fill="url(#ghD)"/>
     <ellipse cx="0" cy="-20" rx="30" ry="35" fill="url(#ghFace)"/>
     <ellipse cx="-11" cy="-22" rx="6" ry="11" fill="#06080a"/>
     <ellipse cx="11" cy="-22" rx="6" ry="11" fill="#06080a"/>
     <path d="M-11 -13 L-14 14" stroke="#2c333a" stroke-width="2.5" opacity=".7"/>
     <path d="M11 -13 L14 10" stroke="#2c333a" stroke-width="2" opacity=".6"/>
     <path d="M-9 0 Q0 14 9 0 Q0 7 -9 0Z" fill="#06080a"/>
     <path d="M-32 -44 Q-41 86 -24 200 L-4 200 Q-19 76 -13 -18 Q-23 -36 -32 -44Z" fill="#050507"/>
     <path d="M32 -44 Q41 86 24 200 L4 200 Q19 76 13 -18 Q23 -36 32 -44Z" fill="#050507"/>
     <path d="M0 -58 Q-5 -8 0 34 Q5 -8 0 -58Z" fill="#050507" opacity=".92"/>
   </g>
   ${fogBottom("150,165,185",.16)}${vignette(.5,.34)}${grainOverlay}`
);

// 7 — DITINGGALKAN (gedung dekay, malam, lumut, garis polisi)
scenes.s7_abandoned = wrap(
  `${moonDefs}${vigDef}${fogDef("120,135,135",.2)}
   <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0e10"/><stop offset=".6" stop-color="#0b0d0e"/><stop offset="1" stop-color="#070808"/></linearGradient>
   <linearGradient id="bl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121315"/><stop offset="1" stop-color="#070808"/></linearGradient>
   <radialGradient id="vine" cx=".5" cy="1" r=".6"><stop offset="0" stop-color="rgba(20,40,22,.6)"/><stop offset="1" stop-color="rgba(20,40,22,0)"/></radialGradient>
   <radialGradient id="redG" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#5a1010"/><stop offset="1" stop-color="#120303"/></radialGradient>`,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>
   ${moon(330, 180, 78)}
   <ellipse cx="420" cy="195" rx="260" ry="30" fill="rgba(8,10,11,.7)"/>
   ${treeline(670, "#040606")}
   <g filter="url(#none)"><rect x="520" y="240" width="560" height="492" fill="url(#bl)"/></g>
   <rect x="498" y="216" width="604" height="30" fill="#0b0c0d"/>
   <polygon points="498,216 800,182 1102,216" fill="#090a0b"/>
   <polygon points="600,216 560,182 640,182" fill="#070808"/>
   ${windows(540, 270, 560, 410, 5, 5, "dead")}
   <rect x="772" y="300" width="62" height="78" fill="url(#redG)" stroke="#0a0a0d" stroke-width="3"/>
   <rect x="740" y="652" width="120" height="80" fill="#040405"/>
   <ellipse cx="560" cy="730" rx="180" ry="90" fill="url(#vine)"/>
   <ellipse cx="1060" cy="740" rx="200" ry="80" fill="url(#vine)"/>
   <g transform="rotate(-3 800 560)"><rect x="360" y="544" width="880" height="34" fill="#b89400"/>
     <g fill="#1a1500">${Array.from({length:20},(_,i)=>`<rect x="${380+i*44}" y="544" width="22" height="34"/>`).join("")}</g>
     <text x="800" y="568" text-anchor="middle" font-family="Georgia, serif" font-size="20" font-weight="bold" fill="#1a1500" style="letter-spacing:6px">DILARANG MASUK</text></g>
   ${fogBottom("120,135,135",.22)}${vignette()}${grainOverlay}`
);

// 8 — PENJELAJAH (gerbang, senter, dari belakang)
scenes.s8_explorer = wrap(
  `${moonDefs}${vigDef}${fogDef("110,120,140",.2)}
   <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#080b12"/><stop offset=".6" stop-color="#0a0c12"/><stop offset="1" stop-color="#070709"/></linearGradient>
   <linearGradient id="bl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e0f13"/><stop offset="1" stop-color="#070709"/></linearGradient>
   <linearGradient id="beam" x1=".5" y1="1" x2=".5" y2="0"><stop offset="0" stop-color="rgba(255,236,180,.32)"/><stop offset="1" stop-color="rgba(255,236,180,0)"/></linearGradient>
   <radialGradient id="torch" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(255,236,180,.9)"/><stop offset="1" stop-color="rgba(255,236,180,0)"/></radialGradient>`,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>
   ${moon(1230, 170, 70)}
   ${treeline(640, "#04050a")}
   <rect x="560" y="210" width="480" height="430" fill="url(#bl)" opacity=".92"/>
   <rect x="540" y="190" width="520" height="26" fill="#0a0b0f"/>
   ${windows(580, 240, 440, 360, 4, 4, "dead")}
   <polygon points="800,560 470,250 1130,250" fill="url(#beam)" opacity=".8"/>
   <g fill="#0c0c10"><rect x="430" y="430" width="740" height="14"/>
     ${Array.from({length:26},(_,i)=>`<rect x="${440+i*28}" y="360" width="7" height="80"/>`).join("")}
     <rect x="430" y="346" width="740" height="16"/></g>
   <g transform="translate(800 880)">
     <ellipse cx="0" cy="-10" rx="120" ry="30" fill="rgba(0,0,0,.5)"/>
     <rect x="-46" y="-300" width="92" height="210" rx="26" fill="#0a0907"/>
     <rect x="-70" y="-250" width="48" height="120" rx="16" fill="#100d09"/>
     <ellipse cx="0" cy="-322" rx="40" ry="44" fill="#080705"/>
     <path d="M-46 -300 Q-58 -360 0 -372 Q58 -360 46 -300 Q24 -334 0 -334 Q-24 -334 -46 -300Z" fill="#06050a"/>
     <rect x="30" y="-270" width="120" height="26" rx="8" transform="rotate(-18 30 -270)" fill="#100d09"/>
     <circle cx="158" cy="-318" r="14" fill="url(#torch)"/>
   </g>
   ${fogBottom("110,120,140",.22)}${vignette(.5,.5)}${grainOverlay}`
);

/* ---------- tulis file ---------- */
let n = 0;
for (const [name, svg] of Object.entries(scenes)) {
  fs.writeFileSync(path.join(OUT, name + ".svg"), svg, "utf8");
  n++;
  console.log("written:", name + ".svg", svg.length, "bytes");
}
console.log("DONE", n, "scenes ->", OUT);
