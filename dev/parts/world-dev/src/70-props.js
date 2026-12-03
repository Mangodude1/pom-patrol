
  mark('props');

  /* =====================================================================
     RUINS, IDOL AND LANTERNS
     Mossy stone from a forgotten cat temple: broken columns, a crumbling
     arch draped with vines, scattered blocks and a carved cat-head idol
     whose eyes still glow. Sites are picked in open ground near the road
     (the inside of the near-loop is preferred) so players see them.
     ===================================================================== */
  const xrng = stream(13);
  const XR = (a, b) => a + (b - a) * xrng();
  const stoneGeos = [], ruinFoliage = [], ruinGlow = [], ruinWood = [];
  function stoneColor(g, mossBias) {
    const off = XR(0, 100);
    return paint(g, (x, y, z, nx, ny, nz, i, out) => {
      out.copy(COL.stone).lerp(COL.stoneDark, 0.45 + noiseB(x * 1.7 + off, z * 1.7 + y) * 0.5);
      out.lerp(C(0x7f7a66), 0.25);
      const top = smooth(0.4, 0.8, ny + noiseC(x * 2 + off, z * 2) * 0.35);
      const drip = smooth(0.25, 0.6, noiseA(x * 3 + off, y * 0.8 + z * 3)) * 0.6;
      out.lerp(COL.moss, clamp(top * 0.95 + drip * (mossBias || 0.5), 0, 0.95));
    });
  }
  // A chipped stone block in world space.
  function block(w, h, d, x, y, z, rx, ry, rz, moss) {
    const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const corner = (Math.abs(vx) > w * 0.49 ? 1 : 0) + (Math.abs(vy) > h * 0.49 ? 1 : 0) + (Math.abs(vz) > d * 0.49 ? 1 : 0);
      const k = corner === 3 ? XR(0.82, 0.95) : 1;
      p.setXYZ(i, vx * k + XR(-0.03, 0.03), vy * k + XR(-0.03, 0.03), vz * k + XR(-0.03, 0.03));
    }
    g.applyMatrix4(trs(x, y, z, rx || 0, ry || 0, rz || 0));
    const f = facet(g); prep(f); stoneColor(f, moss); stoneGeos.push(f);
    return f;
  }
  function column(x, z, r, h, broken, yaw) {
    const y0 = heightAt(x, z) - 0.15;
    block(r * 2.9, 0.4, r * 2.9, x, y0 + 0.2, z, 0, yaw, 0, 0.6);
    const g = new THREE.CylinderGeometry(r, r * 1.08, h, 10, 5);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const a = Math.atan2(vz, vx), fl = 1 + 0.07 * Math.cos(a * 10);   // fluting
      let ny = vy;
      if (broken && vy > h * 0.49) ny = vy - XR(0, h * 0.25) - Math.max(0, Math.cos(a - 1)) * h * 0.15;
      p.setXYZ(i, vx * fl, ny, vz * fl);
    }
    g.applyMatrix4(trs(x, y0 + 0.4 + h / 2, z, XR(-0.04, 0.04), yaw, XR(-0.04, 0.04)));
    const f = facet(g); prep(f); stoneColor(f, 0.7); stoneGeos.push(f);
    if (!broken) block(r * 2.6, 0.32, r * 2.6, x, y0 + 0.4 + h + 0.16, z, 0, yaw, 0, 0.8);
    addCollider(x, z, r * 1.6, 'ruin');
  }
  function fallenDrum(x, z, r, len, yaw) {
    const g = new THREE.CylinderGeometry(r, r, len, 10, 2);
    g.applyMatrix4(trs(x, heightAt(x, z) + r * 0.75, z, Math.PI / 2, yaw, XR(-0.1, 0.1)));
    const f = facet(g); prep(f); stoneColor(f, 0.8); stoneGeos.push(f);
    addCollider(x, z, Math.max(r, len / 2), 'ruin');
  }
  function vineDrape(a, b, sag, hang) {
    const solidW = uvMid(REG.solidW);
    const pts = [];
    for (let k = 0; k <= 12; k++) { const t = k / 12; const p = a.clone().lerp(b, t); p.y -= Math.sin(Math.PI * t) * sag; pts.push(p); }
    const g = tube(pts, () => 0.04, { radial: 4, colorFn: (t, an, out) => out.copy(COL.vine), windFn: (t) => Math.sin(Math.PI * t) * 0.4 });
    { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, solidW[0], solidW[1]); }
    ruinFoliage.push(g);
    for (let k = 0; k < hang; k++) { const p = pts[2 + Math.floor(XR(0, 8))]; ruinFoliage.push(mossCard(p.x, p.y + 0.05, p.z, XR(0.35, 0.55), XR(0.7, 1.6), xrng() < 0.5 ? 'vine' : 'moss')); }
  }
  function arch(x, z, yaw) {
    const y0 = heightAt(x, z) - 0.1;
    const span = 3.6, ph = 2.2, rIn = span / 2;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const W = (lx, ly, lz) => new V3(x + lx * cos + lz * sin, y0 + ly, z - lx * sin + lz * cos);
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const p = W(sx * (rIn + 0.4), 0.3 + k * 0.55, 0);
        block(0.85 + XR(-0.05, 0.05), 0.55, 0.85, p.x, p.y, p.z, 0, yaw + XR(-0.06, 0.06), XR(-0.02, 0.02), 0.6);
      }
      const c = W(sx * (rIn + 0.4), 0, 0); addCollider(c.x, c.z, 0.8, 'ruin');
    }
    // voussoirs (one or two missing, which is what makes it look old)
    const n = 9, missing = [Math.floor(XR(1, 3)), xrng() < 0.5 ? Math.floor(XR(6, 8)) : -1];
    for (let k = 0; k < n; k++) {
      if (missing.includes(k)) continue;
      const a = Math.PI * (k + 0.5) / n;
      const p = W(Math.cos(a) * (rIn + 0.4), ph + 0.2 + Math.sin(a) * (rIn + 0.4), 0);
      const g = new THREE.BoxGeometry(0.62, 0.8, 0.8, 1, 1, 1);
      g.applyMatrix4(trs(p.x, p.y, p.z, 0, yaw, 0).multiply(trs(0, 0, 0, 0, 0, a - Math.PI / 2)));
      const f = facet(g); prep(f); stoneColor(f, 0.9); stoneGeos.push(f);
    }
    // fallen pieces at the foot
    for (let k = 0; k < 3; k++) { const p = W(XR(-2.5, 2.5), 0, XR(0.8, 2.2) * (xrng() < 0.5 ? -1 : 1)); block(XR(0.5, 0.8), 0.5, XR(0.5, 0.8), p.x, heightAt(p.x, p.z) + 0.15, p.z, XR(-0.3, 0.3), XR(0, TAU), XR(-0.3, 0.3), 0.8); }
    // vines draped over the arch
    vineDrape(W(-rIn - 0.6, ph + 0.9, 0.4), W(rIn * 0.3, ph + rIn + 0.6, 0.4), 0.6, 3);
    vineDrape(W(rIn * 0.6, ph + rIn + 0.1, -0.4), W(rIn + 0.6, ph - 0.2, -0.4), 0.4, 2);
  }
  // The carved cat-head idol with glowing eyes, on a stepped plinth.
  function idol(x, z, yaw, scale) {
    const s = scale || 1;
    const y0 = heightAt(x, z) - 0.1;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const W = (lx, ly, lz) => new V3(x + (lx * cos + lz * sin) * s, y0 + ly * s, z + (-lx * sin + lz * cos) * s);
    let p = W(0, 0.25, 0); block(2.3 * s, 0.5 * s, 2.3 * s, p.x, p.y, p.z, 0, yaw, 0, 0.7);
    p = W(0, 0.75, 0); block(1.8 * s, 0.5 * s, 1.8 * s, p.x, p.y, p.z, 0, yaw + 0.03, 0, 0.6);
    const head = [];
    const h = new THREE.IcosahedronGeometry(0.85, 1); h.scale(1.05, 0.88, 0.92); head.push(h);
    for (const sx of [-1, 1]) {
      const ear = new THREE.ConeGeometry(0.36, 0.72, 4); ear.applyMatrix4(trs(sx * 0.5, 0.78, -0.05, 0, Math.PI / 4, -sx * 0.32)); head.push(ear);
    }
    const snout = new THREE.IcosahedronGeometry(0.38, 1); snout.scale(1.25, 0.72, 0.85); snout.translate(0, -0.3, 0.68); head.push(snout);
    const nose = new THREE.ConeGeometry(0.12, 0.14, 3); nose.applyMatrix4(trs(0, -0.12, 1.0, Math.PI / 2 + 0.3, 0, Math.PI)); head.push(nose);
    for (const sx of [-1, 1]) { const brow = new THREE.BoxGeometry(0.42, 0.1, 0.2); brow.applyMatrix4(trs(sx * 0.33, 0.28, 0.72, 0, 0, sx * 0.35)); head.push(brow); }
    const hg = facet(merge(head.map(g => prep(g))));
    hg.applyMatrix4(trs(0, 1.85, 0, 0, 0, 0));
    hg.applyMatrix4(M4().makeScale(s, s, s));
    hg.applyMatrix4(trs(x, y0, z, XR(-0.05, 0.03), yaw, XR(-0.06, 0.06)));
    prep(hg); stoneColor(hg, 0.5); stoneGeos.push(hg);
    // glowing eyes (slitted)
    const eyes = [];
    for (const sx of [-1, 1]) {
      const e = new THREE.SphereGeometry(0.13, 10, 6); e.scale(1, 0.75, 0.4); e.translate(sx * 0.3, 1.85 + 0.1, 0.77);
      prep(e, C(0xffb43c)); eyes.push(e);
      const pupil = new THREE.BoxGeometry(0.035, 0.17, 0.05); pupil.translate(sx * 0.3, 1.95, 0.82); prep(pupil, C(0x2a1206)); eyes.push(pupil);
    }
    const eg = merge(eyes);
    eg.applyMatrix4(M4().makeScale(s, s, s)); eg.applyMatrix4(trs(x, y0, z, 0, yaw, 0));
    ruinGlow.push(eg);
    addCollider(x, z, 1.5 * s, 'ruin');
    return W(0, 1.95, 1.2);
  }
  // Wooden hook-post with a hanging lantern (along the road)
  function hookLantern(x, z, faceX, faceZ) {
    const y0 = heightAt(x, z);
    const yaw = Math.atan2(faceX, faceZ);
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const W = (lx, ly, lz) => new V3(x + lx * cos + lz * sin, y0 + ly, z - lx * sin + lz * cos);
    const pts = [W(0, -0.3, 0), W(0.02, 1.4, 0), W(0, 2.35, 0.05), W(0, 2.6, 0.35), W(0, 2.5, 0.7)];
    ruinWood.push(tube(curvePts(pts, 12), (t) => 0.09 - t * 0.03, { radial: 6, capEnd: true, colorFn: barkColor(COL.barkLight, COL.bark, 0.3, 0.3) }));
    const lp = W(0, 2.0, 0.68);
    const rope = tube([W(0, 2.5, 0.7), lp.clone().add(new V3(0, 0.22, 0))], () => 0.015, { radial: 3, colorFn: (t, a, out) => out.copy(COL.rope) });
    ruinWood.push(rope);
    const parts = [];
    const top = new THREE.ConeGeometry(0.16, 0.15, 6); top.translate(lp.x, lp.y + 0.2, lp.z); prep(top, C(0x2c2520)); ruinWood.push(top);
    const bot = new THREE.CylinderGeometry(0.13, 0.11, 0.05, 6); bot.translate(lp.x, lp.y - 0.17, lp.z); prep(bot, C(0x2c2520)); ruinWood.push(bot);
    const gl = new THREE.CylinderGeometry(0.1, 0.1, 0.3, 6); gl.translate(lp.x, lp.y, lp.z); prep(gl, C(0xffbf66)); ruinGlow.push(gl);
    glowSpots.push({ x: lp.x, y: lp.y, z: lp.z, size: 2.6, color: C(0xffa850) });
    addCollider(x, z, 0.5, 'ruin');
    return lp;
  }

  // The cats' gate: a crumbling temple gateway where the road enters the map.
  (function entryGate() {
    let s = 0;
    while (s < 40 && !inMap(roadPt(s).x, roadPt(s).z, -2.5)) s += 0.5;
    const p = roadPt(s), d = roadDr(s);
    const yaw = Math.atan2(d.x, d.z);
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    // local x = across the road, local z = along the road
    const W = (lx, ly, lz) => new V3(p.x + lx * cos + lz * sin, heightAt(p.x, p.z) + ly, p.z - lx * sin + lz * cos);
    const half = ROAD_HW + 1.1;
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const q = W(sx * half, 0.1 + k * 0.62, 0);
        block(1.05 - k * 0.04, 0.62, 1.05 - k * 0.04, q.x, q.y + 0.31, q.z, 0, yaw + XR(-0.07, 0.07), XR(-0.02, 0.02), 0.7);
      }
      const eq = W(sx * (half - 0.15), 4.2, 0);
      const ear = new THREE.ConeGeometry(0.5, 0.95, 4); ear.applyMatrix4(trs(eq.x, eq.y, eq.z, 0, yaw + Math.PI / 4, -sx * 0.18));
      const ef = facet(ear); prep(ef); stoneColor(ef, 0.6); stoneGeos.push(ef);
    }
    // lintel, cracked in two
    const l1 = W(-half * 0.45, 3.55, 0), l2 = W(half * 0.55, 3.45, 0);
    block(half * 1.15, 0.55, 0.8, l1.x, l1.y, l1.z, 0, yaw, 0.03, 0.9);
    block(half * 0.95, 0.55, 0.8, l2.x, l2.y, l2.z, 0, yaw, -0.06, 0.9);
    vineDrape(W(-half - 0.4, 3.3, 0.45), W(half * 0.2, 3.35, 0.45), 0.5, 3);
    vineDrape(W(half * 0.1, 3.3, -0.45), W(half + 0.4, 3.2, -0.45), 0.35, 2);
    // a small carved cat face on the lintel, eyes lit
    const c = W(0, 3.55, 0);
    const face = new THREE.IcosahedronGeometry(0.45, 1); face.scale(1.1, 0.9, 0.6);
    face.applyMatrix4(trs(c.x + Math.sin(yaw) * -0.35, c.y + 0.1, c.z + Math.cos(yaw) * -0.35, 0, yaw, 0));
    const ff = facet(face); prep(ff); stoneColor(ff, 0.4); stoneGeos.push(ff);
    for (const sx of [-1, 1]) {
      const e = new THREE.SphereGeometry(0.075, 8, 5); e.scale(1, 0.7, 0.5);
      const q = W(sx * 0.17, 3.7, -0.6);
      e.translate(q.x, q.y, q.z); prep(e, C(0xffb43c)); ruinGlow.push(e);
      glowSpots.push({ x: q.x, y: q.y, z: q.z, size: 1.2, color: C(0xffa040) });
    }
  })();

  // ---- pick the ruin sites ----
  function enclosure(x, z) {      // how much road surrounds this spot (inside a loop = high)
    let hits = 0;
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * TAU;
      for (let d = 4; d <= 22; d += 2) { if (dRoadAt(x + Math.cos(a) * d, z + Math.sin(a) * d) < ROAD_HW) { hits++; break; } }
    }
    return hits;
  }
  const ruinSites = [];
  {
    const cands = [];
    for (let x = -HW + 8; x <= HW - 8; x += 2.5) for (let z = -HH + 7; z <= HH - 7; z += 2.5) {
      const dr = dRoadAt(x, z);
      if (dr < 8 || dr > 20) continue;
      if (dRiverAt(x, z) < RIVER_HW + 6) continue;
      if (Math.hypot(x - denCenter.x, z - denCenter.z) < 15) continue;
      if (slopeAt(x, z, 2) > 0.35) continue;
      cands.push({ x, z, dr, enc: enclosure(x, z) });
    }
    for (const c of cands) c.score = c.enc * 1.0 - Math.abs(c.dr - 11) * 0.3 + xrng() * 2;
    cands.sort((a, b) => b.score - a.score);
    for (const c of cands) {
      if (ruinSites.length >= 3) break;
      if (ruinSites.some(r => Math.hypot(r.x - c.x, r.z - c.z) < 28)) continue;
      ruinSites.push(c);
    }
  }
  const idolGlowPos = [];
  ruinSites.forEach((site, k) => {
    // face the nearest road
    const rq = roadQuery(site.x, site.z, 30);
    const rp = rq.i >= 0 ? road[rq.i] : new V3(0, 0, 0);
    const fx = rp.x - site.x, fz = rp.z - site.z, yaw = Math.atan2(fx, fz);
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const L = (lx, lz) => [site.x + lx * cos + lz * sin, site.z - lx * sin + lz * cos];
    if (k === 0) {
      const ip = idol(site.x, site.z, yaw, 1.05);
      idolGlowPos.push(ip);
      let q = L(-2.6, -1.4); column(q[0], q[1], 0.42, XR(2.4, 3.2), false, XR(0, 1));
      q = L(2.7, -1.1); column(q[0], q[1], 0.42, XR(1.2, 2.0), true, XR(0, 1));
      q = L(3.6, 1.6); fallenDrum(q[0], q[1], 0.4, 1.6, yaw + 0.9);
      q = L(-3.4, 1.2); block(0.9, 0.5, 0.7, q[0], heightAt(q[0], q[1]) + 0.1, q[1], 0.1, XR(0, 3), 0.15, 0.7);
      q = L(0, -3.2); block(1.1, 0.45, 0.6, q[0], heightAt(q[0], q[1]) + 0.1, q[1], 0, yaw, 0.08, 0.9);
    } else if (k === 1) {
      arch(site.x, site.z, yaw + XR(-0.35, 0.35));
      let q = L(4.2, 0.5); column(q[0], q[1], 0.38, XR(1.0, 1.8), true, XR(0, 1));
      q = L(-4.0, -0.5); fallenDrum(q[0], q[1], 0.38, 1.4, yaw + XR(0, 3));
    } else {
      for (let c = 0; c < 4; c++) {
        const a = c / 4 * TAU + 0.4, q = L(Math.cos(a) * 2.4, Math.sin(a) * 2.4);
        column(q[0], q[1], 0.36, XR(0.6, 2.4), xrng() < 0.75, XR(0, 1));
      }
      const q = L(0, 0); idol(q[0], q[1], yaw, 0.6);
    }
  });

  // lanterns along the road (bends are good spots), plus one on a bridge
  const roadLanterns = [];
  {
    const n = 5;
    for (let k = 0; k < n; k++) {
      for (let tries = 0; tries < 20; tries++) {
        const s = lerp(30, ROAD_LEN - 25, (k + XR(0.2, 0.8)) / n);
        if (bridges.some(b => s > b.s0 - 4 && s < b.s1 + 4)) continue;
        const i = Math.round(s / ROAD_STEP), p = road[i], d = roadDir[i];
        const side = xrng() < 0.5 ? -1 : 1, off = side * (ROAD_HW + 1.3);
        const x = p.x - d.z * off, z = p.z + d.x * off;
        if (!inMap(x, z, 2) || colliderHit(x, z, 1)) continue;
        if (dRoadAt(x, z) < ROAD_HW + 1.0 || dRiverAt(x, z) < RIVER_HW + 2) continue;
        roadLanterns.push(hookLantern(x, z, d.z * side, -d.x * side));
        break;
      }
    }
  }
  // lights: den lantern (already), the idol's eyes, one bridge lantern
  if (idolGlowPos.length) {
    const ip = idolGlowPos[0];
    lights.push({ x: ip.x, y: ip.y + 0.8, z: ip.z, color: 0xffa040, intensity: 3, dist: 8 });
    glowSpots.push({ x: ip.x, y: ip.y - 0.1, z: ip.z - 0.3, size: 3.0, color: C(0xffa040) });
  }
  if (lanternSpots.length) {
    const ls = lanternSpots[0];
    const lp = hookLantern(ls.x + ls.dx * 0.25, ls.z + ls.dz * 0.25, ls.dx, ls.dz);
    lights.push({ x: lp.x, y: lp.y, z: lp.z, color: 0xffb060, intensity: 5, dist: 10, flicker: true });
  }
  if (stoneGeos.length) addMesh(merge(stoneGeos), matStone, true, true, 'ruins');
  if (ruinFoliage.length) addMesh(merge(ruinFoliage), matFoliage, true, true, 'ruinVines');
  if (ruinWood.length) addMesh(merge(ruinWood), matBark, true, true, 'lanternPosts');
