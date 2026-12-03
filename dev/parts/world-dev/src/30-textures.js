
  mark('textures');

  /* =====================================================================
     HAND-PAINTED TEXTURES (drawn once into canvases at start-up)
     ===================================================================== */
  const trng = stream(7);
  const TR = (a, b) => a + (b - a) * trng();
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function tex(cv, repeat) {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }
  const hsl = (h, s, l, a) => 'hsla(' + h.toFixed(1) + ',' + s.toFixed(1) + '%,' + l.toFixed(1) + '%,' + (a === undefined ? 1 : a) + ')';
  // A pointed leaf shape, base at (x,y), pointing along angle ang.
  function leafPath(g, x, y, len, wid, ang, bend) {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.45, -wid * (1 + bend), len, 0);
    g.quadraticCurveTo(len * 0.5, wid * (1 - bend), 0, 0);
    g.closePath();
  }
  function drawLeaf(g, x, y, len, wid, ang, fill, edge, rib, bend) {
    leafPath(g, x, y, len, wid, ang, bend || 0);
    g.fillStyle = fill; g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = 1.6; g.stroke(); }
    if (rib) { g.beginPath(); g.moveTo(len * 0.05, 0); g.quadraticCurveTo(len * 0.5, -wid * 0.15 * (1 + (bend || 0)), len * 0.9, 0); g.strokeStyle = rib; g.lineWidth = 1.4; g.stroke(); }
    g.restore();
  }

  /* ---------- Foliage atlas (1024 x 1024) ----------
     regions in UV space (u0, v0, u1, v1), v measured from the BOTTOM (three.js flipY) */
  const ATLAS = 1024;
  const REG = {};
  function region(name, x, y, w, h) { REG[name] = { u0: x / ATLAS, u1: (x + w) / ATLAS, v0: 1 - (y + h) / ATLAS, v1: 1 - y / ATLAS }; }
  region('leafA', 0, 0, 512, 512);
  region('leafB', 0, 512, 512, 512);
  region('fern', 512, 0, 256, 512);
  region('ear', 768, 0, 256, 256);
  region('moss', 768, 256, 128, 256);
  region('vine', 896, 256, 128, 256);
  region('leafC', 512, 512, 256, 256);
  region('solidA', 776, 776, 112, 112);
  region('solidB', 904, 776, 112, 112);
  region('solidW', 776, 904, 112, 112);
  region('solidC', 904, 904, 112, 112);
  const uvMid = (r) => [(r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2];

  const foliageTex = (function () {
    const cv = canvas(ATLAS, ATLAS), g = cv.getContext('2d');
    g.clearRect(0, 0, ATLAS, ATLAS);
    // leaf cluster A: medium broadleaf, mossy greens
    function cluster(ox, oy, size, count, lenR, widR, hues, light, sat) {
      const cx = ox + size / 2, cy = oy + size / 2;
      const items = [];
      for (let i = 0; i < count; i++) {
        const a = TR(0, TAU), r = Math.sqrt(trng()) * size * 0.3;
        items.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, a: a + TR(-0.5, 0.5), len: TR(lenR[0], lenR[1]), wid: TR(widR[0], widR[1]), l: TR(light[0], light[1]), h: TR(hues[0], hues[1]) });
      }
      items.sort((p, q) => p.l - q.l);
      for (const it of items) {
        drawLeaf(g, it.x, it.y, it.len, it.wid / 2, it.a, hsl(it.h, sat, it.l), hsl(it.h, sat, it.l * 0.6, 0.8), hsl(it.h - 6, sat * 0.8, Math.min(70, it.l * 1.35), 0.7), TR(-0.25, 0.25));
      }
    }
    cluster(0, 0, 512, 70, [70, 120], [34, 52], [88, 112], [22, 42], 42);
    cluster(0, 512, 512, 46, [100, 160], [44, 70], [120, 150], [18, 34], 38);
    cluster(512, 512, 256, 60, [34, 58], [20, 30], [80, 105], [22, 40], 40);

    // fern frond: base at the bottom, tip at the top
    (function () {
      const ox = 512, w = 256, h = 512, cx = ox + w / 2;
      const rach = (t) => ({ x: cx + Math.sin(t * 2.2) * 6, y: h - 10 - t * (h - 26) });
      const pairs = 26;
      for (let k = 0; k < pairs; k++) {
        const t = 0.06 + k / pairs * 0.92;
        const p = rach(t);
        const L = 112 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.95)), 0.7) * (1 - t * 0.45) + 6;
        for (const side of [-1, 1]) {
          const ang = side * (1.05 - t * 0.25);  // pinnae point outward and a bit up
          const dx = Math.sin(ang), dy = -Math.cos(ang);
          const lobes = Math.max(3, Math.round(L / 9));
          for (let q = lobes; q >= 1; q--) {
            const f = q / lobes;
            const lx = p.x + dx * L * f, ly = p.y + dy * L * f;
            const sz = 7.5 * (1 - f * 0.55) + 2;
            const l = 40 + f * 14 + (1 - t) * 4;
            g.fillStyle = hsl(88 + t * 10, 48, l);
            g.beginPath(); g.ellipse(lx, ly, sz, sz * 1.5, ang + side * 0.9, 0, TAU); g.fill();
          }
          g.strokeStyle = hsl(85, 40, 34); g.lineWidth = 2.2;
          g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + dx * L * 0.95, p.y + dy * L * 0.95); g.stroke();
        }
      }
      g.strokeStyle = hsl(75, 38, 30); g.lineWidth = 5;
      g.beginPath(); for (let t = 0; t <= 1.001; t += 0.05) { const p = rach(t * 0.98); t === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y); } g.stroke();
    })();

    // elephant ear: heart shaped, tip up, notch at the bottom
    (function () {
      const ox = 768, w = 256, cx = ox + w / 2;
      g.beginPath();
      g.moveTo(cx, 10);
      g.bezierCurveTo(cx + 120, 70, cx + 130, 190, cx + 70, 246);
      g.quadraticCurveTo(cx + 25, 250, cx, 196);
      g.quadraticCurveTo(cx - 25, 250, cx - 70, 246);
      g.bezierCurveTo(cx - 130, 190, cx - 120, 70, cx, 10);
      g.closePath();
      g.fillStyle = hsl(118, 34, 27); g.fill();
      g.save(); g.clip();
      for (let i = 0; i < 40; i++) { g.fillStyle = hsl(TR(105, 130), 32, TR(24, 34), 0.35); g.beginPath(); g.arc(cx + TR(-110, 110), TR(20, 240), TR(10, 40), 0, TAU); g.fill(); }
      g.strokeStyle = hsl(95, 30, 46, 0.85); g.lineWidth = 3.5;
      g.beginPath(); g.moveTo(cx, 200); g.lineTo(cx, 18); g.stroke();
      g.lineWidth = 2;
      for (let k = 0; k < 7; k++) {
        const y = 190 - k * 25;
        for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(cx, y); g.quadraticCurveTo(cx + sd * 55, y - 10, cx + sd * (95 - k * 9), y - 45 + k * 2); g.stroke(); }
      }
      g.restore();
      g.strokeStyle = hsl(110, 35, 17); g.lineWidth = 3; g.stroke();
    })();

    // hanging moss strands
    (function () {
      const ox = 768, oy = 256;
      for (let i = 0; i < 46; i++) {
        let x = ox + TR(10, 118), y = oy + TR(2, 20);
        const L = TR(90, 240);
        g.strokeStyle = hsl(TR(70, 90), TR(18, 28), TR(32, 50), 0.95); g.lineWidth = TR(1.5, 3.5);
        g.beginPath(); g.moveTo(x, y);
        for (let t = 0; t < L; t += 8) { x += TR(-2.2, 2.2); y += 8; g.lineTo(x, Math.min(oy + 254, y)); }
        g.stroke();
      }
      g.fillStyle = hsl(78, 22, 36); g.fillRect(ox + 6, oy + 2, 116, 10);
    })();

    // vine strip with small heart leaves
    (function () {
      const ox = 896, oy = 256, cx = ox + 64;
      g.strokeStyle = hsl(60, 30, 22); g.lineWidth = 5;
      g.beginPath(); for (let y = 0; y <= 256; y += 8) { const x = cx + Math.sin(y * 0.05) * 10; y === 0 ? g.moveTo(x, oy + y) : g.lineTo(x, oy + y); } g.stroke();
      for (let y = 10, k = 0; y < 250; y += 20, k++) {
        const sd = k % 2 ? 1 : -1, x = cx + Math.sin(y * 0.05) * 10;
        drawLeaf(g, x, oy + y, TR(34, 48), TR(12, 17), sd > 0 ? TR(0.2, 0.7) : Math.PI - TR(0.2, 0.7), hsl(TR(95, 120), 38, TR(24, 36)), hsl(100, 38, 16, 0.7), null, 0);
      }
    })();

    // flat colour swatches (used by solid geometry that shares the foliage material)
    g.fillStyle = hsl(100, 36, 30); g.fillRect(768, 768, 128, 128);
    g.fillStyle = hsl(135, 32, 25); g.fillRect(896, 768, 128, 128);
    g.fillStyle = '#ffffff'; g.fillRect(768, 896, 128, 128);
    g.fillStyle = hsl(92, 38, 30); g.fillRect(896, 896, 128, 128);
    const t = tex(cv, false);
    t.generateMipmaps = true;
    return t;
  })();

  /* ---------- Road: packed clay with wheel ruts, pebbles, cracks, paw prints ----------
     u runs across the road, v along it. Tiles seamlessly every ROAD_TILE units. */
  const ROAD_TILE = 22;
  const roadTex = (function () {
    const W = 256, H = 1024, cv = canvas(W, H), g = cv.getContext('2d');
    g.fillStyle = '#c89363'; g.fillRect(0, 0, W, H);
    const wrapDraw = (fn) => { fn(0); fn(-H); fn(H); };
    // soft blotches
    for (let i = 0; i < 260; i++) {
      const x = TR(0, W), y = TR(0, H), r = TR(10, 46), l = TR(48, 66);
      wrapDraw((o) => { const gr = g.createRadialGradient(x, y + o, 0, x, y + o, r); gr.addColorStop(0, hsl(TR(24, 32), 40, l, 0.22)); gr.addColorStop(1, hsl(28, 40, l, 0)); g.fillStyle = gr; g.fillRect(x - r, y + o - r, r * 2, r * 2); });
    }
    // wheel / foot ruts: two darker compacted bands
    for (const cu of [0.33, 0.67]) {
      const cx = cu * W;
      for (let y = 0; y < H; y += 2) {
        const wob = Math.sin(y / H * TAU * 2) * 4 + Math.sin(y / H * TAU * 5 + cu * 9) * 2;
        g.fillStyle = 'rgba(92,52,26,0.10)'; g.fillRect(cx - 20 + wob, y, 40, 2);
        g.fillStyle = 'rgba(80,44,20,0.10)'; g.fillRect(cx - 11 + wob, y, 22, 2);
      }
      for (let k = 0; k < 14; k++) {
        const off = TR(-14, 14);
        g.strokeStyle = 'rgba(70,40,20,0.16)'; g.lineWidth = TR(1, 2.2);
        g.beginPath(); g.moveTo(cx + off, 0);
        for (let y = 0; y <= H; y += 32) g.lineTo(cx + off + Math.sin(y / H * TAU * 2) * 4 + Math.sin(y / H * TAU * 5 + cu * 9) * 2, y);
        g.stroke();
      }
    }
    // dry lighter crown in the middle and lighter dust near the edges of the ruts
    for (let y = 0; y < H; y += 2) { g.fillStyle = 'rgba(236,196,150,0.06)'; g.fillRect(W * 0.43, y, W * 0.14, 2); }
    // cracks
    for (let i = 0; i < 26; i++) {
      let x = TR(30, W - 30), y = TR(0, H), a = TR(0, TAU);
      g.strokeStyle = 'rgba(86,50,26,0.45)'; g.lineWidth = TR(0.8, 1.6);
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 7; k++) { a += TR(-0.8, 0.8); x += Math.cos(a) * 7; y += Math.sin(a) * 7; g.lineTo(x, y); }
      g.stroke();
    }
    // pebbles
    for (let i = 0; i < 340; i++) {
      const x = TR(6, W - 6), y = TR(0, H), r = TR(1.2, 4.2), l = TR(38, 70);
      wrapDraw((o) => {
        g.fillStyle = 'rgba(60,36,20,0.35)'; g.beginPath(); g.ellipse(x + 0.8, y + o + 1.0, r, r * 0.8, 0, 0, TAU); g.fill();
        g.fillStyle = hsl(TR(25, 40), TR(8, 22), l); g.beginPath(); g.ellipse(x, y + o, r, r * 0.8, TR(0, 3), 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,240,210,0.25)'; g.beginPath(); g.ellipse(x - r * 0.3, y + o - r * 0.3, r * 0.4, r * 0.3, 0, 0, TAU); g.fill();
      });
    }
    // cat paw prints in the dust, walking along the road
    for (let k = 0; k < 4; k++) {
      const cu = TR(0.25, 0.75) * W, y0 = TR(0, H);
      for (let st = 0; st < 6; st++) {
        const x = cu + (st % 2 ? 7 : -7), y = y0 + st * 30;
        wrapDraw((o) => {
          const yy = ((y % H) + H) % H + o;
          g.fillStyle = 'rgba(96,56,28,0.30)';
          g.beginPath(); g.ellipse(x, yy, 4.2, 3.4, 0, 0, TAU); g.fill();
          for (let q = 0; q < 4; q++) { g.beginPath(); g.arc(x - 4.5 + q * 3, yy - 5.2 - (q === 1 || q === 2 ? 1.2 : 0), 1.4, 0, TAU); g.fill(); }
        });
      }
    }
    // edges: crumbly dark soil with moss creeping in
    for (let y = 0; y < H; y += 1) {
      const e1 = 20 + Math.sin(y * 0.05) * 5 + Math.sin(y * 0.013) * 7;
      const e2 = 20 + Math.sin(y * 0.041 + 2) * 5 + Math.sin(y * 0.017 + 1) * 7;
      g.fillStyle = 'rgba(78,62,36,0.85)'; g.fillRect(0, y, e1 * 0.55, 1); g.fillRect(W - e2 * 0.55, y, e2 * 0.55, 1);
      g.fillStyle = 'rgba(92,64,36,0.45)'; g.fillRect(e1 * 0.55, y, e1 * 0.5, 1); g.fillRect(W - e2 * 1.05, y, e2 * 0.5, 1);
    }
    for (let i = 0; i < 420; i++) {
      const side = trng() < 0.5, x = side ? TR(0, 24) : TR(W - 24, W), y = TR(0, H);
      g.strokeStyle = hsl(TR(70, 95), 40, TR(22, 34), 0.9); g.lineWidth = TR(1, 2);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (side ? TR(2, 9) : -TR(2, 9)), y + TR(-6, 6)); g.stroke();
    }
    const t = tex(cv, true);
    return t;
  })();

  /* ---------- Bark: vertical fibres and knots (light, tinted by vertex colour) ---------- */
  const barkTex = (function () {
    const W = 256, H = 256, cv = canvas(W, H), g = cv.getContext('2d');
    g.fillStyle = '#cfc6b8'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 180; i++) {
      let x = TR(0, W); const w = TR(1, 5), l = TR(52, 82);
      g.strokeStyle = hsl(30, 12, l, TR(0.35, 0.8)); g.lineWidth = w;
      for (const ox of [-W, 0, W]) {
        g.beginPath(); let xx = x + ox; g.moveTo(xx, -10);
        for (let y = 0; y <= H + 10; y += 16) { xx += TR(-2.5, 2.5); g.lineTo(xx, y); }
        g.stroke();
      }
    }
    for (let i = 0; i < 8; i++) {
      const x = TR(20, W - 20), y = TR(20, H - 20);
      g.strokeStyle = 'rgba(70,58,46,0.6)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(x, y, TR(4, 9), TR(8, 14), 0, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(60,48,38,0.5)'; g.beginPath(); g.ellipse(x, y, 3, 6, 0, 0, TAU); g.fill();
    }
    return tex(cv, true);
  })();

  /* ---------- Wood planks: long grain lines along u ---------- */
  const woodTex = (function () {
    const W = 256, H = 128, cv = canvas(W, H), g = cv.getContext('2d');
    g.fillStyle = '#d9cdb9'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) {
      let y = TR(0, H); g.strokeStyle = hsl(30, 18, TR(55, 75), TR(0.3, 0.7)); g.lineWidth = TR(0.8, 2.5);
      g.beginPath(); g.moveTo(-5, y);
      for (let x = 0; x <= W + 10; x += 16) { y += TR(-1.2, 1.2); g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const x = TR(30, W - 30), y = TR(20, H - 20);
      g.strokeStyle = 'rgba(90,70,50,0.6)'; g.lineWidth = 1.5;
      for (let k = 1; k < 4; k++) { g.beginPath(); g.ellipse(x, y, 4 * k + 2, 2 * k + 1, 0, 0, TAU); g.stroke(); }
    }
    g.strokeStyle = 'rgba(70,55,40,0.5)'; g.lineWidth = 2; g.strokeRect(1, 1, W - 2, H - 2);
    return tex(cv, true);
  })();

  /* ---------- Stone: speckles, pits and hairline cracks ---------- */
  const stoneTex = (function () {
    const W = 256, H = 256, cv = canvas(W, H), g = cv.getContext('2d');
    g.fillStyle = '#c8c8c0'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 1400; i++) { g.fillStyle = hsl(TR(60, 100), 6, TR(55, 90), TR(0.2, 0.5)); const r = TR(0.6, 3); g.fillRect(TR(0, W), TR(0, H), r, r); }
    for (let i = 0; i < 40; i++) { const x = TR(0, W), y = TR(0, H), r = TR(6, 26); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(90,96,80,0.22)'); gr.addColorStop(1, 'rgba(90,96,80,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let i = 0; i < 10; i++) {
      let x = TR(0, W), y = TR(0, H), a = TR(0, TAU); g.strokeStyle = 'rgba(60,60,52,0.5)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { a += TR(-0.7, 0.7); x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); } g.stroke();
    }
    return tex(cv, true);
  })();

  /* ---------- Ground detail: mottled moss, leaf litter specks (multiplies vertex colour) ---------- */
  const groundTex = (function () {
    const W = 256, H = 256, cv = canvas(W, H), g = cv.getContext('2d');
    g.fillStyle = '#e6e6e0'; g.fillRect(0, 0, W, H);
    const wrap = (fn) => { for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) fn(ox, oy); };
    for (let i = 0; i < 120; i++) {
      const x = TR(0, W), y = TR(0, H), r = TR(8, 34), l = TR(70, 100);
      wrap((ox, oy) => { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, hsl(TR(60, 100), 15, l, 0.35)); gr.addColorStop(1, hsl(80, 15, l, 0)); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); });
    }
    for (let i = 0; i < 520; i++) {   // tiny leaves and twigs
      const x = TR(0, W), y = TR(0, H), a = TR(0, TAU), l = TR(5, 11);
      wrap((ox, oy) => { drawLeaf(g, x + ox, y + oy, l, l * 0.35, a, hsl(TR(30, 90), TR(10, 35), TR(55, 85), 0.55), null, null, 0); });
    }
    for (let i = 0; i < 18; i++) {
      const x = TR(0, W), y = TR(0, H), a = TR(0, TAU), l = TR(6, 14);
      wrap((ox, oy) => { g.strokeStyle = 'rgba(80,70,55,0.18)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); });
    }
    return tex(cv, true);
  })();
