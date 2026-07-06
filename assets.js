/* ===== PENUNGGU — Art Assets (original SVG, dibuat sendiri) =====
 * Gaya: siluet sinematik + rim-light dingin (ala horror modern),
 * hantu bergaya Kuntilanak (DreadOut/Pamali), dekay ala Silent Hill.
 * Semua ID gradient diberi sufiks unik biar tidak bentrok antar-SVG.
 */
window.ART = (function () {

  // --- Maya berdiri (murung, di dekat jendela) ---
  const girlStand = `
  <svg viewBox="0 0 120 292" class="art">
    <defs>
      <linearGradient id="dressA" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#160f1c"/><stop offset=".5" stop-color="#241b30"/><stop offset="1" stop-color="#0f0a15"/>
      </linearGradient>
    </defs>
    <path d="M38 48 Q29 122 40 178 L82 178 Q93 122 84 48 Q80 17 61 15 Q42 17 38 48Z" fill="#08080b"/>
    <rect x="50" y="222" width="9" height="62" rx="3" fill="#0c0b11"/>
    <rect x="63" y="222" width="9" height="62" rx="3" fill="#0c0b11"/>
    <path d="M46 282 h17 v8 h-19 z" fill="#040305"/>
    <path d="M59 282 h17 v8 h-19 z" fill="#040305"/>
    <path d="M42 82 Q46 73 61 73 Q76 73 80 82 L91 212 Q80 226 61 226 Q42 226 31 212Z" fill="url(#dressA)"/>
    <path d="M45 88 Q34 142 37 198 L45 198 Q45 142 53 94Z" fill="#15101f"/>
    <path d="M77 88 Q88 142 85 198 L77 198 Q77 142 69 94Z" fill="#15101f"/>
    <rect x="54" y="61" width="14" height="16" rx="5" fill="#15111d"/>
    <ellipse cx="61" cy="46" rx="19" ry="22" fill="#181320"/>
    <path d="M41 44 Q39 92 49 124 L55 60 Q45 52 41 44Z" fill="#08080b"/>
    <path d="M81 44 Q83 92 73 124 L67 60 Q77 52 81 44Z" fill="#08080b"/>
    <path d="M80 84 L90 210" stroke="rgba(120,165,215,.22)" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <path d="M84 50 Q92 122 82 176" stroke="rgba(120,165,215,.16)" stroke-width="2" fill="none"/>
  </svg>`;

  // --- Maya duduk memeluk lutut ---
  const girlSit = `
  <svg viewBox="0 0 150 156" class="art">
    <defs><linearGradient id="sitA" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#241b30"/><stop offset="1" stop-color="#0f0a15"/></linearGradient></defs>
    <path d="M50 26 Q41 84 52 124 L98 124 Q109 84 100 26 Q93 5 75 7 Q57 9 50 26Z" fill="#08080b"/>
    <path d="M32 152 Q28 98 75 88 Q122 98 118 152Z" fill="url(#sitA)"/>
    <path d="M40 124 Q60 102 75 102 Q90 102 110 124 L105 140 Q75 118 45 140Z" fill="#15101f"/>
    <ellipse cx="75" cy="40" rx="18" ry="20" fill="#15111d"/>
    <path d="M118 152 Q122 100 100 84" stroke="rgba(120,165,215,.2)" stroke-width="2.2" fill="none"/>
  </svg>`;

  // --- figur kecil (korban sendirian di ujung lorong) ---
  const figureSmall = `
  <svg viewBox="0 0 60 150" class="art">
    <path d="M18 44 Q12 100 20 136 L40 136 Q48 100 42 44 Q40 18 30 16 Q20 18 18 44Z" fill="#070709"/>
    <path d="M20 70 Q24 64 30 64 Q36 64 40 70 L45 138 Q30 146 15 138Z" fill="#120d18"/>
    <ellipse cx="30" cy="40" rx="13" ry="15" fill="#120d18"/>
    <path d="M43 70 L45 138" stroke="rgba(120,165,215,.16)" stroke-width="1.6" fill="none"/>
  </svg>`;

  // --- trio perundung (condong ke korban, satu menunjuk) ---
  const bullies = `
  <svg viewBox="0 0 250 200" class="art">
    <g transform="translate(0,0)">
      <path d="M30 60 Q22 120 30 188 L66 188 Q74 120 66 60 Q63 30 48 28 Q33 30 30 60Z" fill="#070709"/>
      <path d="M34 92 Q40 84 48 84 Q56 84 62 92 L70 190 Q48 198 26 190Z" fill="#100c16"/>
      <ellipse cx="48" cy="56" rx="16" ry="18" fill="#100c16"/>
    </g>
    <g transform="translate(70,14)">
      <path d="M30 50 Q22 110 30 174 L62 174 Q70 110 62 50 Q59 24 46 22 Q33 24 30 50Z" fill="#060608"/>
      <path d="M34 80 Q40 72 46 72 Q52 72 58 80 L66 176 Q46 184 26 176Z" fill="#0e0a14"/>
      <ellipse cx="46" cy="46" rx="15" ry="17" fill="#0e0a14"/>
      <path d="M60 96 L118 70" stroke="#0e0a14" stroke-width="9" stroke-linecap="round"/>
    </g>
    <g transform="translate(140,6)">
      <path d="M30 56 Q22 118 30 184 L64 184 Q72 118 64 56 Q61 28 47 26 Q33 28 30 56Z" fill="#070709"/>
      <path d="M34 86 Q40 78 47 78 Q54 78 60 86 L68 186 Q47 194 26 186Z" fill="#110d17"/>
      <ellipse cx="47" cy="52" rx="15" ry="17" fill="#110d17"/>
    </g>
  </svg>`;

  // --- Hantu (Kuntilanak: gaun putih, rambut panjang, melayang) ---
  const ghost = `
  <svg viewBox="0 0 180 330" class="art">
    <defs>
      <linearGradient id="ghD" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="rgba(226,233,239,.55)"/>
        <stop offset=".55" stop-color="rgba(198,210,221,.30)"/>
        <stop offset="1" stop-color="rgba(180,196,212,0)"/>
      </linearGradient>
      <radialGradient id="ghFace" cx=".5" cy=".42" r=".62">
        <stop offset="0" stop-color="#dde3e8"/><stop offset=".7" stop-color="#aab4bd"/><stop offset="1" stop-color="#7d8893"/>
      </radialGradient>
    </defs>
    <path d="M90 72 C129 74 139 144 141 206 L152 312 Q133 290 116 314 Q100 290 90 316 Q80 290 64 314 Q47 290 28 312 L39 206 C41 144 51 74 90 72Z" fill="url(#ghD)"/>
    <path d="M60 124 Q31 206 27 256 Q25 270 34 268 Q43 232 72 156Z" fill="url(#ghD)"/>
    <path d="M120 124 Q149 206 153 256 Q155 270 146 268 Q137 232 108 156Z" fill="url(#ghD)"/>
    <ellipse cx="90" cy="62" rx="30" ry="35" fill="url(#ghFace)"/>
    <ellipse cx="79" cy="60" rx="6" ry="11" fill="#06080a"/>
    <ellipse cx="101" cy="60" rx="6" ry="11" fill="#06080a"/>
    <path d="M79 69 L76 96" stroke="#2c333a" stroke-width="2.5" opacity=".7"/>
    <path d="M101 69 L104 92" stroke="#2c333a" stroke-width="2" opacity=".6"/>
    <path d="M81 82 Q90 96 99 82 Q90 89 81 82Z" fill="#06080a"/>
    <path d="M58 38 Q49 168 66 282 L86 282 Q71 158 77 64 Q67 46 58 38Z" fill="#050507"/>
    <path d="M122 38 Q131 168 114 282 L94 282 Q109 158 103 64 Q113 46 122 38Z" fill="#050507"/>
    <path d="M90 24 Q85 74 90 116 Q95 74 90 24Z" fill="#050507" opacity=".92"/>
  </svg>`;

  // --- Penjelajah (jaket berkerudung, ransel, memegang senter) ---
  const explorer = `
  <svg viewBox="0 0 150 292" class="art">
    <rect x="18" y="98" width="32" height="64" rx="11" fill="#14110d"/>
    <rect x="52" y="222" width="10" height="62" rx="3" fill="#0b0a08"/>
    <rect x="66" y="222" width="10" height="62" rx="3" fill="#0b0a08"/>
    <path d="M48 284 h18 v8 h-20z" fill="#040303"/>
    <path d="M62 284 h18 v8 h-20z" fill="#040303"/>
    <path d="M44 94 Q52 83 68 83 Q84 83 90 95 L98 214 Q84 226 67 226 Q50 226 38 214Z" fill="#181410"/>
    <path d="M46 92 Q40 60 68 54 Q96 60 90 92 Q80 74 68 74 Q56 74 46 92Z" fill="#100d0a"/>
    <ellipse cx="68" cy="64" rx="17" ry="19" fill="#0c0a07"/>
    <path d="M86 102 L122 122 L117 133 L80 116Z" fill="#15120c"/>
    <rect x="118" y="118" width="18" height="10" rx="2" fill="#2c2c30"/>
    <circle cx="138" cy="123" r="7" fill="#ffe9a0"/>
    <circle cx="138" cy="123" r="13" fill="rgba(255,226,150,.35)"/>
    <path d="M44 96 L38 212" stroke="rgba(120,165,215,.2)" stroke-width="2.4" fill="none"/>
    <path d="M90 96 L98 212" stroke="rgba(120,165,215,.12)" stroke-width="2" fill="none"/>
  </svg>`;

  // --- garis pepohonan (horizon) ---
  const trees = `
  <svg viewBox="0 0 1200 200" preserveAspectRatio="none" class="art-trees">
    <path d="M0 200 L0 120 Q20 70 35 110 Q50 60 70 105 Q90 50 110 100 Q130 70 150 110
      Q175 55 200 105 Q220 75 245 110 Q270 60 295 105 Q320 80 345 112 Q375 58 400 108
      Q425 78 450 112 Q480 60 505 106 Q530 82 560 112 Q590 62 615 108 Q645 80 670 112
      Q700 58 725 106 Q755 82 785 112 Q815 64 840 108 Q870 80 895 112 Q925 60 950 106
      Q980 82 1010 112 Q1040 62 1065 108 Q1095 80 1120 112 Q1150 64 1175 108 L1200 120 L1200 200Z"
      fill="#050608"/>
  </svg>`;

  // --- overlay retakan dinding (dekay) ---
  const cracks = `
  <svg viewBox="0 0 400 400" preserveAspectRatio="none" class="art-cracks">
    <g stroke="#000" stroke-width="1.4" fill="none" opacity=".55">
      <path d="M60 0 L72 60 L58 110 L80 180 L70 250 L92 330"/>
      <path d="M72 60 L110 80 M58 110 L30 140 M80 180 L120 200 M70 250 L40 290"/>
      <path d="M320 0 L300 70 L330 130 L305 210 L335 300"/>
      <path d="M300 70 L260 90 M330 130 L370 160 M305 210 L270 250"/>
      <path d="M180 360 L200 300 L175 230 L205 150"/>
    </g>
  </svg>`;

  return { girlStand, girlSit, figureSmall, bullies, ghost, explorer, trees, cracks };
})();
