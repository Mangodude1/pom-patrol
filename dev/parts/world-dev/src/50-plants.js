
  mark('plants');

  /* =====================================================================
     PLANT AND ROCK TEMPLATES
     Each template is real geometry built from tubes, lofted sheets and leaf
     cards. A few variants of each are made and then instanced hundreds of
     times with a random scale, turn and tint.
     ===================================================================== */
  const prng = stream(8);
  const PR = (a, b) => a + (b - a) * prng();
  const up = new V3(0, 1, 0);

  // palette (sRGB hex -> linear Color)
  const COL = {
    barkDark: C(0x3a2a1c), bark: C(0x5e4430), barkLight: C(0x7c6048),
    deadBark: C(0x7a7064), deadDark: C(0x4c443a), lichen: C(0x9aa27a),
    moss: C(0x4f6e2a), mossLight: C(0x76913a), mossDark: C(0x2f4a22),
    leafTop: C(0xd9e8b0), leafMid: C(0x9fb98a), leafBot: C(0x46604e),
    palmBase: C(0x8a9a3e), palmTip: C(0x4f7a2e), palmDead: C(0x8a6a3a),
    stone: C(0x8b8c80), stoneDark: C(0x5c5f56),
    vine: C(0x3d4f22), rope: C(0x9c8660)
  };

  /* A canopy clump: a lumpy core blob plus leaf cards scattered over it.
     Normals are pointed away from the canopy centre so the whole crown
     shades softly like one fluffy mass (a classic stylised-tree trick). */
  function clump(cx, cy, cz, r, flatY, opts) {
    const reg = REG[opts.region], solid = uvMid(REG[opts.solid]);
    const nc = opts.normalCenter || new V3(cx, cy, cz);
    const parts = [];
    // core blob
    const core = new THREE.IcosahedronGeometry(r * 0.66, r > 2.2 ? 1 : 0);
    const pa = core.attributes.position;
    const seedOff = PR(0, 100);
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const k = 1 + noiseC(x * 1.3 + seedOff, z * 1.3 + y) * 0.18;
      pa.setXYZ(i, x * k, y * k * flatY, z * k);
    }
    core.translate(cx, cy, cz);
    prep(core, null, 0, solid);
    const coreCount = core.attributes.position.count;
    parts.push(core);
    // leaf cards
    const n = opts.cards || Math.round(10 + r * r * 4);
    const pos = [], uv = [], idx = [];
    for (let c = 0; c < n; c++) {
      const d = new V3(PR(-1, 1), PR(-0.35, 1), PR(-1, 1)).normalize();
      const rr = r * PR(0.55, 0.85);
      const p = new V3(cx + d.x * rr, cy + d.y * rr * flatY, cz + d.z * rr);
      const sz = r * PR(0.75, 1.05) * (opts.cardScale || 1);
      const nrm = d.clone().add(new V3(PR(-0.6, 0.6), PR(-0.2, 0.6), PR(-0.6, 0.6))).normalize();
      const ax = new V3().crossVectors(nrm, Math.abs(nrm.y) > 0.95 ? new V3(1, 0, 0) : up).normalize();
      const ay = new V3().crossVectors(ax, nrm).normalize();
      const rot = PR(0, TAU), ca = Math.cos(rot), sa = Math.sin(rot);
      const ux = ax.clone().multiplyScalar(ca).addScaledVector(ay, sa), uy = ay.clone().multiplyScalar(ca).addScaledVector(ax, -sa);
      const b = pos.length / 3;
      for (const [sx, sy, U, Vv] of [[-1, -1, reg.u0, reg.v0], [1, -1, reg.u1, reg.v0], [1, 1, reg.u1, reg.v1], [-1, 1, reg.u0, reg.v1]]) {
        pos.push(p.x + (ux.x * sx + uy.x * sy) * sz * 0.5, p.y + (ux.y * sx + uy.y * sy) * sz * 0.5, p.z + (ux.z * sx + uy.z * sy) * sz * 0.5);
        uv.push(U, Vv);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    parts.push(makeGeo(pos, null, uv, null, null, idx));
    const g = merge(parts);
    // spherised normals, colours by height in the clump, wind by height in tree
    const P2 = g.attributes.position, N2 = g.attributes.normal;
    const out = new THREE.Color();
    const top = opts.top || COL.leafTop, mid = opts.mid || COL.leafMid, bot = opts.bot || COL.leafBot;
    for (let i = 0; i < P2.count; i++) {
      const x = P2.getX(i), y = P2.getY(i), z = P2.getZ(i);
      const a = new V3(x - cx, (y - cy) / flatY, z - cz).normalize();
      const b2 = new V3(x - nc.x, y - nc.y, z - nc.z).normalize();
      const nn = a.multiplyScalar(0.55).add(b2.multiplyScalar(0.45)).normalize();
      N2.setXYZ(i, nn.x, nn.y, nn.z);
      const h = clamp((y - cy) / (r * flatY) * 0.5 + 0.5, 0, 1);
      if (h > 0.5) out.copy(mid).lerp(top, (h - 0.5) * 2); else out.copy(bot).lerp(mid, h * 2);
      const jit = (0.92 + noiseB(x * 0.9 + seedOff, z * 0.9) * 0.12) * (i < coreCount ? 0.72 : 1);
      g.attributes.color.setXYZ(i, out.r * jit, out.g * jit, out.b * jit);
      g.attributes.aWind.setX(i, (opts.wind || 0.5) * (0.7 + 0.3 * h));
    }
    return g;
  }

  // Bark colour helper for tubes: base bark, crevices, moss creeping up from the ground.
  function barkColor(base, dark, mossAmt, mossTop) {
    return (t, a, out, ny) => {
      out.copy(base).lerp(dark, 0.35 + 0.35 * Math.sin(a * 5 + t * 9));
      const m = (mossAmt || 0) * (1 - smooth(0, mossTop || 0.35, t)) + (ny > 0.35 ? (ny - 0.35) * 0.8 : 0) * (mossAmt ? 1 : 0.4);
      if (m > 0) out.lerp(COL.moss, clamp(m, 0, 0.85));
    };
  }

  /* ---------- 1. Giant buttress tree ---------- */
  function makeGiant() {
    const H = PR(11.5, 14.5);
    const lx = PR(-0.8, 0.8), lz = PR(-0.8, 0.8);
    const trunk = curvePts([new V3(0, -0.6, 0), new V3(lx * 0.5, H * 0.3, lz * 0.3), new V3(-lx * 0.4, H * 0.62, -lz * 0.2), new V3(lx * 0.3, H, lz * 0.4)], 20);
    const rT = (t) => 0.95 * (1 - t * 0.48) + 0.9 * Math.pow(1 - t, 7);
    const barkParts = [];
    barkParts.push(tube(trunk, rT, { radial: 12, flute: 0.12, fluteN: 6, twist: 1.3, uvScale: 0.35, colorFn: barkColor(COL.bark, COL.barkDark, 0.8, 0.3) }));
    // buttress fins
    const nf = 5 + Math.floor(PR(0, 2.99));
    const a0 = PR(0, TAU);
    const finTips = [];
    for (let f = 0; f < nf; f++) {
      const ang = a0 + f / nf * TAU + PR(-0.3, 0.3);
      const L = PR(2.4, 3.8), hT = PR(2.4, 3.9), steps = 10;
      const pos = [], idx = [], uv = [];
      for (let k = 0; k <= steps; k++) {
        const u = k / steps;
        const x = 0.45 + L * u, yT = hT * Math.pow(1 - u, 1.7) + 0.05, th = 0.34 * (1 - u) + 0.07;
        const wig = Math.sin(u * Math.PI) * 0.35 * (f % 2 ? 1 : -1);
        const sec = [[x, -0.5, -th / 2], [x, yT - th * 0.4, -th / 2], [x + th * 0.2, yT, 0], [x, yT - th * 0.4, th / 2], [x, -0.5, th / 2]];
        for (const s of sec) { pos.push(s[0], s[1], s[2] + wig); uv.push(u * L * 0.35, s[1] * 0.35); }
        if (k < steps) for (let q = 0; q < 4; q++) { const a = k * 5 + q, b = a + 5; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      }
      const g = makeGeo(pos, null, uv, null, null, idx);
      g.rotateY(-ang);
      paint(g, (x, y, z, nx, ny, nz, i, out) => { const t = clamp(y / 3, 0, 1); out.copy(COL.bark).lerp(COL.barkDark, 0.25); out.lerp(COL.moss, 0.55 * (1 - t) + (ny > 0.3 ? 0.25 : 0)); });
      barkParts.push(g);
      finTips.push({ x: Math.cos(ang) * (0.45 + L), z: Math.sin(ang) * (0.45 + L), ang });
    }
    // surface roots snaking away from the fin tips
    for (const ft of finTips) {
      if (prng() < 0.35) continue;
      const pts = [];
      let x = ft.x, z = ft.z, a = ft.ang;
      for (let k = 0; k < 6; k++) { pts.push(new V3(x, 0.08 - k * 0.07, z)); a += PR(-0.5, 0.5); x += Math.cos(a) * 0.5; z += Math.sin(a) * 0.5; }
      barkParts.push(tube(curvePts(pts, 10), (t) => 0.17 * (1 - t) + 0.04, { radial: 6, uvScale: 0.5, colorFn: barkColor(COL.bark, COL.barkDark, 0.6, 1) }));
    }
    // branches and canopy clumps
    const top = trunk[trunk.length - 1];
    const leafParts = [];
    const nb = 4 + Math.floor(PR(0, 1.99));
    const canopyCenter = new V3(top.x, top.y + 1.5, top.z);
    const branchEnds = [];
    for (let b = 0; b < nb; b++) {
      const ang = b / nb * TAU + PR(-0.4, 0.4);
      const ti = Math.floor(PR(0.72, 0.92) * (trunk.length - 1));
      const s = trunk[ti];
      const reach = PR(3.6, 5.4), rise = PR(1.6, 3.2);
      const e = new V3(s.x + Math.cos(ang) * reach, s.y + rise, s.z + Math.sin(ang) * reach);
      const m = new V3(s.x + Math.cos(ang) * reach * 0.45, s.y + rise * 0.75 + 0.4, s.z + Math.sin(ang) * reach * 0.45);
      const pts = curvePts([s, m, e], 10);
      barkParts.push(tube(pts, (t) => 0.42 * (1 - t) + 0.12, { radial: 7, uvScale: 0.4, colorFn: barkColor(COL.bark, COL.barkDark, 0, 0) }));
      branchEnds.push({ e, m, ang });
      leafParts.push(clump(e.x, e.y + 0.4, e.z, PR(2.6, 3.4), 0.58, { region: 'leafB', solid: 'solidB', normalCenter: canopyCenter, wind: 0.35, top: C(0xd2e6a8), mid: C(0x98b88e), bot: C(0x35584a) }));
      const off = PR(1.6, 2.4);
      leafParts.push(clump(e.x + Math.cos(ang + 1.2) * off, e.y - 0.4, e.z + Math.sin(ang + 1.2) * off, PR(1.8, 2.4), 0.6, { region: 'leafB', solid: 'solidB', normalCenter: canopyCenter, wind: 0.4, top: C(0xd2e6a8), mid: C(0x98b88e), bot: C(0x35584a) }));
    }
    leafParts.push(clump(canopyCenter.x, canopyCenter.y + 1.2, canopyCenter.z, PR(3.0, 3.8), 0.6, { region: 'leafB', solid: 'solidB', normalCenter: canopyCenter, wind: 0.3, top: C(0xdcecb0), mid: C(0x9fbe90), bot: C(0x35584a) }));
    // lianas hanging from branches down towards the ground
    const solidW = uvMid(REG.solidW);
    for (const be of branchEnds) {
      if (prng() < 0.4) continue;
      const s = be.m.clone().lerp(be.e, PR(0.3, 0.8));
      const drop = PR(0.45, 0.85) * s.y;
      const pts = [s, new V3(s.x + PR(-0.6, 0.6), s.y - drop * 0.5, s.z + PR(-0.6, 0.6)), new V3(s.x + PR(-1, 1), s.y - drop, s.z + PR(-1, 1))];
      const g = tube(curvePts(pts, 14), () => 0.05, { radial: 4, colorFn: (t, a, out) => out.copy(COL.vine).lerp(COL.mossDark, t), windFn: (t) => t * 0.6 });
      prep(g, null, 0, solidW); { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, solidW[0], solidW[1]); }
      leafParts.push(g);
      // a hanging moss beard on the branch
      leafParts.push(mossCard(be.m.x, be.m.y - 0.1, be.m.z, PR(0.6, 0.9), PR(1.4, 2.4)));
    }
    return { bark: merge(barkParts), leaves: merge(leafParts), H, crownR: 5.5 };
  }

  // Hanging moss: two crossed cards (alpha cut texture), sways with the wind.
  function mossCard(x, y, z, w, h, region) {
    const reg = REG[region || 'moss'];
    const geos = [];
    const yaw = PR(0, Math.PI);
    for (let k = 0; k < 2; k++) {
      const a = yaw + k * Math.PI / 2, dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2;
      const pos = [x - dx, y - h, z - dz, x + dx, y - h, z + dz, x + dx, y, z + dz, x - dx, y, z - dz];
      const uv = [reg.u0, reg.v0, reg.u1, reg.v0, reg.u1, reg.v1, reg.u0, reg.v1];
      const nor = [0, 0.6, 0.8, 0, 0.6, 0.8, 0, 0.8, 0.6, 0, 0.8, 0.6];
      const col = [0.85, 0.9, 0.8, 0.85, 0.9, 0.8, 1, 1, 1, 1, 1, 1];
      geos.push(makeGeo(pos, nor, uv, col, [0.9, 0.9, 0.1, 0.1], [0, 1, 2, 0, 2, 3]));
    }
    return merge(geos);
  }

  /* ---------- 2. Palm: segmented trunk + drooping fronds of single leaflets ---------- */
  function makePalm() {
    const H = PR(6.5, 9.0);
    const la = PR(0, TAU), lean = PR(0.6, 1.6);
    const trunk = [];
    for (let i = 0; i <= 44; i++) { const t = i / 44; const b = lean * Math.pow(t, 1.8); trunk.push(new V3(Math.cos(la) * b, t * H - 0.3, Math.sin(la) * b)); }
    const segLen = 0.42;
    const rT = (t) => { const seg = (t * H / segLen) % 1; return (0.3 - 0.1 * t + 0.2 * Math.pow(1 - t, 9)) * (1 + 0.1 * Math.pow(seg, 3)); };
    const trunkG = tube(trunk, rT, { radial: 8, uvScale: 0.6, colorFn: (t, a, out) => { const seg = (t * H / segLen) % 1; out.copy(COL.barkLight).lerp(COL.bark, seg < 0.2 ? 0.8 : 0.2); out.lerp(C(0x9b8a6a), 0.3 * t); } });
    const top = trunk[trunk.length - 1];
    const fronds = [];
    const nf = 10 + Math.floor(PR(0, 4));
    const crown = top.clone();
    const solidW = uvMid(REG.solidW);
    for (let f = 0; f < nf; f++) {
      const dead = f >= nf - 2;
      const ang = f / nf * TAU * 1.0 + PR(-0.25, 0.25) + (f % 2) * 0.3;
      let el = dead ? PR(-0.9, -0.5) : PR(0.25, 0.85);
      const L = dead ? PR(2.2, 3.0) : PR(3.2, 4.4);
      const steps = 14, st = L / steps;
      const droop = dead ? 0.05 : PR(0.09, 0.15);
      let p = top.clone().add(new V3(0, 0.1, 0));
      const pos = [], col = [], idx = [], wind = [];
      const spine = [];
      for (let i = 0; i <= steps; i++) {
        const dir = new V3(Math.cos(ang) * Math.cos(el), Math.sin(el), Math.sin(ang) * Math.cos(el));
        spine.push({ p: p.clone(), dir: dir.clone(), t: i / steps });
        p.addScaledVector(dir, st); el -= droop;
      }
      const cBase = dead ? COL.palmDead : COL.palmBase, cTip = dead ? C(0x6b4d28) : COL.palmTip;
      const pushV = (v, t, w) => { pos.push(v.x, v.y, v.z); tmpC.copy(cBase).lerp(cTip, t); col.push(tmpC.r, tmpC.g, tmpC.b); wind.push(w); };
      // flat spine ribbon
      for (let i = 0; i < spine.length; i++) {
        const s = spine[i], side = new V3().crossVectors(s.dir, up).normalize();
        const w = 0.05 * (1 - s.t) + 0.015;
        pushV(s.p.clone().addScaledVector(side, w), s.t, s.t * 1.1); pushV(s.p.clone().addScaledVector(side, -w), s.t, s.t * 1.1);
        if (i < spine.length - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      // leaflets
      for (let i = 2; i < spine.length - 1; i++) {
        const s = spine[i];
        const side = new V3().crossVectors(s.dir, up).normalize();
        const ll = (Math.sin(Math.PI * Math.pow(s.t, 0.8)) * 0.85 + 0.2) * L / 4;
        for (const sd of [1, -1]) {
          if (dead && prng() < 0.3) continue;
          const ld = side.clone().multiplyScalar(sd * 0.8).addScaledVector(s.dir, 0.55).add(new V3(0, dead ? -0.9 : -0.35, 0)).normalize();
          const bw = 0.08;
          const b0 = s.p.clone().addScaledVector(s.dir, -bw), b1 = s.p.clone().addScaledVector(s.dir, bw);
          const m = s.p.clone().addScaledVector(ld, ll * 0.5).add(new V3(0, -ll * 0.08, 0));
          const m0 = m.clone().addScaledVector(s.dir, -0.07), m1 = m.clone().addScaledVector(s.dir, 0.07);
          const tip = s.p.clone().addScaledVector(ld, ll).add(new V3(0, -ll * 0.3, 0));
          const b = pos.length / 3, wt = s.t * 1.1;
          pushV(b0, s.t, wt); pushV(b1, s.t, wt); pushV(m0, s.t + 0.1, wt + 0.15); pushV(m1, s.t + 0.1, wt + 0.15); pushV(tip, Math.min(1, s.t + 0.35), wt + 0.3);
          idx.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 4);
        }
      }
      const nor = [];
      for (let i = 0; i < pos.length; i += 3) { const v = new V3(pos[i] - crown.x, pos[i + 1] - crown.y, pos[i + 2] - crown.z).normalize().multiplyScalar(0.5).add(new V3(0, 0.85, 0)).normalize(); nor.push(v.x, v.y, v.z); }
      const uv = []; for (let i = 0; i < pos.length / 3; i++) uv.push(solidW[0], solidW[1]);
      fronds.push(makeGeo(pos, nor, uv, col, wind, idx));
    }
    // coconuts
    const nuts = [];
    for (let k = 0; k < 4; k++) {
      const a = PR(0, TAU);
      const g = new THREE.IcosahedronGeometry(0.17, 1);
      g.translate(top.x + Math.cos(a) * 0.28, top.y - 0.25, top.z + Math.sin(a) * 0.28);
      prep(g, C(0x4a3a1e), 0);
      nuts.push(g);
    }
    return { bark: merge([trunkG].concat(nuts)), leaves: merge(fronds), H, crownR: 3.6, top };
  }

  /* ---------- 3. Gnarled dead tree with vines and hanging moss ---------- */
  function makeDead() {
    const H = PR(6, 8.5);
    const ctrl = [new V3(0, -0.5, 0)];
    for (let i = 1; i <= 4; i++) ctrl.push(new V3(PR(-0.8, 0.8), i / 4 * H, PR(-0.8, 0.8)));
    const trunk = curvePts(ctrl, 28);
    const rT = (t) => 0.42 * (1 - t * 0.72) + 0.5 * Math.pow(1 - t, 8);
    const col = barkColor(COL.deadBark, COL.deadDark, 0.5, 0.25);
    const barkParts = [tube(trunk, rT, { radial: 10, flute: 0.22, fluteN: 5, twist: 0.9, uvScale: 0.4, capEnd: true, colorFn: col })];
    const leafParts = [];
    const solidW = uvMid(REG.solidW);
    const hangPts = [];
    function branch(start, dir, len, r0, depth) {
      const pts = [start.clone()];
      let p = start.clone(), d = dir.clone();
      const n = 5;
      for (let i = 0; i < n; i++) {
        d.add(new V3(PR(-0.5, 0.5), PR(-0.35, 0.35), PR(-0.5, 0.5))).normalize();
        p = p.clone().addScaledVector(d, len / n); pts.push(p);
      }
      const cp = curvePts(pts, 12);
      barkParts.push(tube(cp, (t) => r0 * (1 - t * 0.85) + 0.02, { radial: 6, uvScale: 0.5, capEnd: true, colorFn: col }));
      hangPts.push(cp[Math.floor(cp.length * PR(0.3, 0.9))]);
      if (depth < 1) {
        const nk = 1 + Math.floor(PR(0, 2));
        for (let k = 0; k < nk; k++) {
          const i = Math.floor(PR(0.4, 0.8) * cp.length);
          const dd = d.clone().add(new V3(PR(-1, 1), PR(0, 0.8), PR(-1, 1))).normalize();
          branch(cp[i], dd, len * PR(0.4, 0.6), r0 * 0.45, depth + 1);
        }
      }
    }
    const nb = 3 + Math.floor(PR(0, 2.99));
    for (let b = 0; b < nb; b++) {
      const t = PR(0.45, 0.92);
      const s = trunk[Math.floor(t * (trunk.length - 1))];
      const a = b / nb * TAU + PR(-0.5, 0.5);
      branch(s, new V3(Math.cos(a), PR(0.15, 0.9), Math.sin(a)).normalize(), PR(2.2, 3.8), rT(t) * 0.6, 0);
    }
    // roots
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * TAU + PR(-0.4, 0.4), L = PR(1.2, 2.2);
      const pts = [new V3(0, 0.5, 0), new V3(Math.cos(a) * L * 0.5, 0.25, Math.sin(a) * L * 0.5), new V3(Math.cos(a) * L, -0.25, Math.sin(a) * L)];
      barkParts.push(tube(curvePts(pts, 8), (t) => 0.22 * (1 - t) + 0.04, { radial: 6, colorFn: col }));
    }
    // vines and moss beards hanging from the branches
    for (const hp of hangPts) {
      const r = prng();
      if (r < 0.45) {
        const len = PR(1.2, Math.min(4.0, hp.y - 0.4));
        const pts = [hp.clone(), new V3(hp.x + PR(-0.3, 0.3), hp.y - len * 0.5, hp.z + PR(-0.3, 0.3)), new V3(hp.x + PR(-0.5, 0.5), hp.y - len, hp.z + PR(-0.5, 0.5))];
        const g = tube(curvePts(pts, 10), (t) => 0.035 * (1 - t * 0.5), { radial: 3, colorFn: (t, a, out) => out.copy(COL.vine).lerp(C(0x56602e), t), windFn: (t) => t * 0.7 });
        { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, solidW[0], solidW[1]); }
        leafParts.push(g);
        if (prng() < 0.6) leafParts.push(mossCard(pts[2].x, pts[2].y + 0.9, pts[2].z, 0.35, 0.9, 'vine'));
      } else if (r < 0.85) {
        leafParts.push(mossCard(hp.x, hp.y, hp.z, PR(0.5, 0.8), PR(1.0, 2.0)));
      }
    }
    return { bark: merge(barkParts), leaves: leafParts.length ? merge(leafParts) : null, H, crownR: 3 };
  }

  /* ---------- 4. Broadleaf tree / round tree / bush ---------- */
  function makeBroadleaf(kind) {
    const barkParts = [], leafParts = [];
    let H, crownR;
    if (kind === 'bush') {
      H = PR(1.2, 2.0); crownR = 1.6;
      const center = new V3(0, H * 0.45, 0);
      const n = 4 + Math.floor(PR(0, 3));
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + PR(-0.4, 0.4), d = PR(0.3, 0.9);
        leafParts.push(clump(Math.cos(a) * d, PR(0.5, 1.1), Math.sin(a) * d, PR(0.75, 1.1), 0.8, { region: 'leafC', solid: 'solidC', normalCenter: center, wind: 0.25, cards: 11, top: C(0xdbe8a8), mid: C(0x9db57a), bot: C(0x3f5a3e) }));
      }
      leafParts.push(clump(0, H * 0.75, 0, PR(0.8, 1.1), 0.8, { region: 'leafC', solid: 'solidC', normalCenter: center, wind: 0.3, cards: 11, top: C(0xdbe8a8), mid: C(0x9db57a), bot: C(0x3f5a3e) }));
    } else {
      H = kind === 'tree' ? PR(5.5, 7.5) : PR(3.8, 5.0);
      crownR = kind === 'tree' ? 3.2 : 2.6;
      const lx = PR(-0.5, 0.5), lz = PR(-0.5, 0.5);
      const split = H * 0.55;
      const trunk = curvePts([new V3(0, -0.4, 0), new V3(lx * 0.4, split * 0.5, lz * 0.4), new V3(lx, split, lz)], 12);
      barkParts.push(tube(trunk, (t) => 0.3 * (1 - t * 0.4) + 0.2 * Math.pow(1 - t, 6), { radial: 8, uvScale: 0.5, flute: 0.06, colorFn: barkColor(COL.bark, COL.barkDark, 0.6, 0.4) }));
      const top = trunk[trunk.length - 1];
      const center = new V3(top.x, H * 0.82, top.z);
      const limbs = kind === 'tree' ? 3 : 2;
      for (let l = 0; l < limbs; l++) {
        const a = l / limbs * TAU + PR(-0.5, 0.5), reach = PR(0.8, 1.6) * (kind === 'tree' ? 1.2 : 0.9);
        const e = new V3(top.x + Math.cos(a) * reach, H * PR(0.72, 0.9), top.z + Math.sin(a) * reach);
        barkParts.push(tube(curvePts([top, top.clone().lerp(e, 0.5).add(new V3(0, 0.3, 0)), e], 8), (t) => 0.2 * (1 - t * 0.6), { radial: 6, uvScale: 0.5, colorFn: barkColor(COL.bark, COL.barkDark, 0, 0) }));
        leafParts.push(clump(e.x, e.y + 0.2, e.z, PR(1.5, 2.1) * (kind === 'tree' ? 1.1 : 1), 0.72, { region: 'leafA', solid: 'solidA', normalCenter: center, wind: 0.45 }));
      }
      leafParts.push(clump(center.x, center.y + 0.5, center.z, PR(1.6, 2.2), 0.75, { region: 'leafA', solid: 'solidA', normalCenter: center, wind: 0.4 }));
      if (kind === 'tree') leafParts.push(clump(center.x + PR(-0.8, 0.8), center.y - 0.6, center.z + PR(-0.8, 0.8), PR(1.3, 1.7), 0.7, { region: 'leafA', solid: 'solidA', normalCenter: center, wind: 0.45 }));
    }
    return { bark: barkParts.length ? merge(barkParts) : null, leaves: merge(leafParts), H, crownR };
  }

  /* ---------- Fern rosette: arched fronds with an alpha-cut frond texture ---------- */
  function makeFern(big) {
    const reg = REG.fern, solidW = uvMid(REG.solidW);
    const n = big ? 9 + Math.floor(PR(0, 4)) : 7 + Math.floor(PR(0, 3));
    const geos = [];
    const a0 = PR(0, TAU);
    for (let f = 0; f < n; f++) {
      const yaw = a0 + f / n * TAU + PR(-0.2, 0.2);
      const L = big ? PR(1.5, 2.2) : PR(0.9, 1.4);
      const W = L * 0.5;
      let el = PR(0.95, 1.3);
      const elEnd = PR(-0.45, 0.05);
      const steps = 4;
      const dirH = new V3(Math.cos(yaw), 0, Math.sin(yaw));
      const side = new V3(-Math.sin(yaw), 0, Math.cos(yaw));
      const roll = PR(-0.25, 0.25);
      let p = new V3(dirH.x * 0.05, 0.03, dirH.z * 0.05);
      const pos = [], uv = [], col = [], wind = [], idx = [], nor = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const e = lerp(el, elEnd, Math.pow(t, 0.8));
        const dir = dirH.clone().multiplyScalar(Math.cos(e)).add(new V3(0, Math.sin(e), 0));
        const width = W * 0.5;
        const sd = side.clone().applyAxisAngle(dir, roll);
        const n0 = new V3().crossVectors(sd, dir).normalize();
        if (n0.y < 0) n0.negate();
        const nn = n0.multiplyScalar(0.4).add(new V3(0, 0.8, 0)).normalize();
        for (let k = -1; k <= 1; k++) {
          const v = p.clone().addScaledVector(sd, k * width).add(new V3(0, k === 0 ? width * 0.16 : 0, 0));
          pos.push(v.x, v.y, v.z);
          uv.push(lerp(reg.u0, reg.u1, (k + 1) / 2), lerp(reg.v0, reg.v1, t));
          const sh = 0.6 + 0.4 * t;
          col.push(sh, sh, sh * 0.95);
          wind.push(Math.pow(t, 1.5) * 0.45);
          nor.push(nn.x, nn.y, nn.z);
        }
        if (i < steps) { const b = i * 3; idx.push(b, b + 3, b + 1, b + 1, b + 3, b + 4, b + 1, b + 4, b + 2, b + 2, b + 4, b + 5); }
        p = p.clone().addScaledVector(dir, L / steps);
      }
      geos.push(makeGeo(pos, nor, uv, col, wind, idx));
    }
    // fiddleheads: little curled young fronds in the middle
    for (let k = 0; k < (big ? 1 : 0); k++) {
      const pts = [];
      const yaw = PR(0, TAU), h = PR(0.35, 0.6);
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        if (t < 0.55) pts.push(new V3(Math.cos(yaw) * t * 0.15, t / 0.55 * h, Math.sin(yaw) * t * 0.15));
        else { const a = (t - 0.55) / 0.45 * Math.PI * 1.6; const rr = 0.09 * (1 - (t - 0.55)); pts.push(new V3(Math.cos(yaw) * (0.08 + Math.sin(a) * rr), h + (1 - Math.cos(a)) * rr * 0.9 - (t - 0.55) * 0.15, Math.sin(yaw) * (0.08 + Math.sin(a) * rr))); }
      }
      const g = tube(pts, (t) => 0.025 * (1 - t * 0.5), { radial: 3, colorFn: (t, a, out) => out.copy(C(0x8fb04f)), windFn: (t) => 0.1 });
      { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, solidW[0], solidW[1]); }
      geos.push(g);
    }
    return merge(geos);
  }

  /* ---------- Elephant ear: big heart-shaped leaves on stalks ---------- */
  function makeEar() {
    const reg = REG.ear, solidW = uvMid(REG.solidW);
    const geos = [];
    const n = 3 + Math.floor(PR(0, 4));
    for (let l = 0; l < n; l++) {
      const yaw = l / n * TAU + PR(-0.4, 0.4);
      const hgt = PR(0.6, 1.5), L = PR(1.0, 1.6);
      const dirH = new V3(Math.cos(yaw), 0, Math.sin(yaw)), side = new V3(-Math.sin(yaw), 0, Math.cos(yaw));
      const attach = dirH.clone().multiplyScalar(PR(0.2, 0.45)).add(new V3(0, hgt, 0));
      const stalk = tube(curvePts([new V3(0, -0.05, 0), dirH.clone().multiplyScalar(0.1).add(new V3(0, hgt * 0.6, 0)), attach], 5), (t) => 0.045 * (1 - t * 0.4), { radial: 4, colorFn: (t, a, out) => out.copy(C(0x5d7a32)).lerp(C(0x3e5a28), t), windFn: (t) => t * 0.3 });
      { const uv = stalk.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, solidW[0], solidW[1]); }
      geos.push(stalk);
      // leaf surface: v from notch (0) to tip (1), u across; pitched forward and drooping
      const pitch = PR(0.35, 0.8);
      const pos = [], uv = [], col = [], wind = [], idx = [], nor = [];
      const NU = 4, NVv = 5;
      for (let j = 0; j <= NVv; j++) {
        const v = j / NVv;
        const along = v * L;
        const droopA = pitch + v * v * 0.9;     // leaf curls down toward the tip
        const fwd = dirH.clone().multiplyScalar(Math.cos(droopA) * along * 0.9);
        const upv = Math.sin(pitch) * along * 0.6 - v * v * L * 0.35;
        for (let i = 0; i <= NU; i++) {
          const u = i / NU, x = (u - 0.5) * L * 0.95;
          const cup = (x * x) * 0.35;
          const p = attach.clone().add(fwd).addScaledVector(side, x).add(new V3(0, upv + cup, 0)).addScaledVector(dirH, -0.12);
          pos.push(p.x, p.y, p.z);
          uv.push(lerp(reg.u0, reg.u1, u), lerp(reg.v0, reg.v1, 0.03 + v * 0.95));
          col.push(1, 1, 1); wind.push(0.3 + v * 0.4);
          const nn = new V3(-dirH.x * 0.3, 1, -dirH.z * 0.3).normalize(); nor.push(nn.x, nn.y, nn.z);
          if (i < NU && j < NVv) { const a = j * (NU + 1) + i, b = a + NU + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
        }
      }
      geos.push(makeGeo(pos, nor, uv, col, wind, idx));
    }
    return merge(geos);
  }

  /* ---------- Grass tuft ---------- */
  function makeGrass(tall) {
    const solidW = uvMid(REG.solidW);
    const pos = [], col = [], wind = [], idx = [], nor = [];
    const n = tall ? 12 : 9;
    for (let b = 0; b < n; b++) {
      const yaw = PR(0, TAU), lean = PR(0.15, 0.6), h = tall ? PR(0.6, 1.1) : PR(0.3, 0.6);
      const r0 = PR(0, 0.12);
      const base = new V3(Math.cos(yaw) * r0, 0, Math.sin(yaw) * r0);
      const dir = new V3(Math.cos(yaw), 0, Math.sin(yaw)), side = new V3(-Math.sin(yaw), 0, Math.cos(yaw));
      const w = tall ? 0.05 : 0.04;
      const b0 = pos.length / 3;
      const p1 = base.clone().addScaledVector(dir, lean * h * 0.3).add(new V3(0, h * 0.55, 0));
      const tip = base.clone().addScaledVector(dir, lean * h).add(new V3(0, h * (1 - lean * 0.3), 0));
      for (const [p, ww, t] of [[base, w, 0], [p1, w * 0.7, 0.55]]) {
        for (const s of [-1, 1]) { const v = p.clone().addScaledVector(side, s * ww); pos.push(v.x, v.y, v.z); }
        for (let k = 0; k < 2; k++) { tmpC.copy(C(0x5a7330)).lerp(C(0xa9b85a), t); col.push(tmpC.r, tmpC.g, tmpC.b); wind.push(t * 0.6); nor.push(0, 1, 0); }
      }
      pos.push(tip.x, tip.y, tip.z); tmpC.copy(C(0xd0c878)); col.push(tmpC.r, tmpC.g, tmpC.b); wind.push(0.9); nor.push(dir.x * 0.3, 1, dir.z * 0.3);
      idx.push(b0, b0 + 1, b0 + 3, b0, b0 + 3, b0 + 2, b0 + 2, b0 + 3, b0 + 4);
    }
    const uv = []; for (let i = 0; i < pos.length / 3; i++) uv.push(solidW[0], solidW[1]);
    return makeGeo(pos, nor, uv, col, wind, idx);
  }

  /* ---------- Rocks ---------- */
  function makeRock(flat) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    jiggle(g, 0.22, PR(0.8, 1.6), noiseA);
    g.scale(PR(0.9, 1.3), flat ? PR(0.35, 0.5) : PR(0.55, 0.85), PR(0.8, 1.1));
    const f = facet(g);
    prep(f);
    const off = PR(0, 50);
    paint(f, (x, y, z, nx, ny, nz, i, out) => {
      out.copy(COL.stone).lerp(COL.stoneDark, 0.5 + noiseB(x * 2 + off, z * 2) * 0.6);
      const m = smooth(0.35, 0.75, ny + noiseC(x * 2.5 + off, z * 2.5) * 0.3);
      out.lerp(COL.moss, m * 0.9);
    });
    return f;
  }

  /* ---------- Glowing mushroom cluster (stems + glowing caps) ---------- */
  function makeMushrooms() {
    const stems = [], caps = [];
    const n = 3 + Math.floor(PR(0, 5));
    for (let i = 0; i < n; i++) {
      const a = PR(0, TAU), d = PR(0, 0.35), h = PR(0.15, 0.42), r = PR(0.07, 0.17);
      const x = Math.cos(a) * d, z = Math.sin(a) * d, tilt = PR(-0.25, 0.25);
      const top = new V3(x + tilt * h, h, z + tilt * h * 0.5);
      stems.push(tube([new V3(x, -0.05, z), new V3(x + tilt * h * 0.4, h * 0.5, z), top], (t) => r * 0.32 * (1 - t * 0.3), { radial: 6, colorFn: (t, a2, out) => out.copy(C(0xd8ccb0)).lerp(C(0xbfae8a), t) }));
      const cap = new THREE.SphereGeometry(r, 9, 5, 0, TAU, 0, Math.PI * 0.55);
      cap.scale(1, 0.7, 1);
      cap.translate(top.x, top.y - r * 0.1, top.z);
      prep(cap);
      paint(cap, (x2, y2, z2, nx, ny, nz, k, out) => { const s = 0.55 + 0.45 * clamp(ny, 0, 1); out.setRGB(s, s, s); });
      caps.push(cap);
      // gills: a slightly darker disc under the cap
      const gill = new THREE.CircleGeometry(r * 0.95, 9); gill.rotateX(Math.PI / 2); gill.translate(top.x, top.y - r * 0.12, top.z);
      prep(gill, C(0x777777)); caps.push(gill);
    }
    return { stems: merge(stems), caps: merge(caps) };
  }

  /* ---------- Root arch (used along the road edge) ---------- */
  function makeRootArch() {
    const L = PR(1.6, 2.6), hgt = PR(0.08, 0.2);
    const pts = curvePts([new V3(-L / 2, -0.2, PR(-0.3, 0.3)), new V3(-L * 0.2, hgt, PR(-0.3, 0.3)), new V3(L * 0.15, hgt * 0.6, PR(-0.3, 0.3)), new V3(L / 2, -0.2, PR(-0.3, 0.3))], 12);
    return tube(pts, (t) => 0.12 * (1 - Math.abs(t - 0.3) * 0.6), { radial: 6, uvScale: 0.6, flute: 0.12, fluteN: 3, flatten: [1, 0.7], colorFn: barkColor(COL.barkLight, COL.bark, 0.5, 1) });
  }

  /* ---------- Fallen mossy log ---------- */
  function makeLog() {
    const L = PR(3.5, 5.5), r = PR(0.32, 0.5);
    const pts = curvePts([new V3(-L / 2, r * 0.7, 0), new V3(0, r * 0.8, PR(-0.3, 0.3)), new V3(L / 2, r * 0.6, PR(-0.2, 0.2))], 12);
    const g = tube(pts, (t) => r * (1 - t * 0.2), { radial: 9, uvScale: 0.4, capEnd: true, flute: 0.08, colorFn: (t, a, out, ny) => { out.copy(COL.bark).lerp(COL.barkDark, 0.4); if (ny > 0.1) out.lerp(COL.moss, smooth(0.1, 0.7, ny) * 0.9); } });
    return g;
  }

  // Build the variants once.
  const T = {
    giant: [makeGiant(), makeGiant(), makeGiant()],
    palm: [makePalm(), makePalm(), makePalm()],
    dead: [makeDead(), makeDead(), makeDead()],
    tree: [makeBroadleaf('tree'), makeBroadleaf('tree'), makeBroadleaf('round'), makeBroadleaf('round')],
    bush: [makeBroadleaf('bush'), makeBroadleaf('bush'), makeBroadleaf('bush')],
    fern: [makeFern(true), makeFern(false), makeFern(true)],
    ear: [makeEar(), makeEar()],
    grass: [makeGrass(false), makeGrass(true), makeGrass(false)],
    rock: [makeRock(false), makeRock(false), makeRock(true), makeRock(true)],
    shroom: [makeMushrooms(), makeMushrooms(), makeMushrooms()],
    root: [makeRootArch(), makeRootArch(), makeRootArch()],
    log: [makeLog(), makeLog()]
  };
