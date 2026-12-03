
  mark('route');

  /* =====================================================================
     ROUTE: THE ROAD
     The road is grown like a turtle drawing: straight pieces and arcs.
     Every road gets an S-bend, a hairpin, a long sweep and a near-loop
     (an omega-shaped bulb whose neck almost touches), in a random order,
     plus random filler wiggles. Each new piece is checked: it must stay on
     the map and never come closer than MINGAP to an older part of the road.
     Dead ends are fixed by backing up a piece and trying again.
     ===================================================================== */
  function generateRoad() {
    const MINGAP = 11, WIN = 24, STEP = 0.5, M = 6, D = Math.PI / 180, ENTRY = 16;
    const CELL = MINGAP;
    let bestRes = null, found = 0;
    for (let attempt = 0; attempt < 260; attempt++) {
      const r = mulberry32((seed * 7919 + attempt * 104729 + 1) >>> 0);
      const R = (a, b) => a + (b - a) * r();
      // spatial grid of placed points (for the gap test)
      const grid = new Map();
      const gkey = (x, z) => (Math.floor(x / CELL) + 50) * 1000 + (Math.floor(z / CELL) + 50);
      let pts = [];
      const addPts = (arr) => { for (const p of arr) { pts.push(p); const k = gkey(p.x, p.z); let b = grid.get(k); if (!b) grid.set(k, b = []); b.push(p); } };
      const removeLast = (n) => { for (let i = 0; i < n; i++) { const p = pts.pop(); const b = grid.get(gkey(p.x, p.z)); b.splice(b.lastIndexOf(p), 1); } };
      function sim(ops, p) {
        const out = []; let X = p.x, Z = p.z, H = p.h, Sx = p.s;
        for (const op of ops) {
          if (op[0] === 's') {
            const n = Math.max(1, Math.round(op[1] / STEP));
            for (let i = 0; i < n; i++) { X += Math.cos(H) * STEP; Z += Math.sin(H) * STEP; Sx += STEP; out.push({ x: X, z: Z, h: H, s: Sx }); }
          } else {
            const rad = op[1], ang = op[2], len = Math.abs(ang) * rad;
            const n = Math.max(1, Math.round(len / STEP)), dh = ang / n, st = len / n;
            for (let i = 0; i < n; i++) { H += dh / 2; X += Math.cos(H) * st; Z += Math.sin(H) * st; H += dh / 2; Sx += st; out.push({ x: X, z: Z, h: H, s: Sx }); }
          }
        }
        return out;
      }
      const g2 = MINGAP * MINGAP;
      function near(p, list, upto) {   // is p too close to an older point (grid + the new list)?
        const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
        for (let zz = cz - 1; zz <= cz + 1; zz++) for (let xx = cx - 1; xx <= cx + 1; xx++) {
          const b = grid.get((xx + 50) * 1000 + (zz + 50)); if (!b) continue;
          for (const q of b) { if (p.s - q.s < WIN) continue; const dx = p.x - q.x, dz = p.z - q.z; if (dx * dx + dz * dz < g2) return true; }
        }
        if (list) for (let k = 0; k < upto; k++) { const q = list[k]; if (p.s - q.s < WIN) break; const dx = p.x - q.x, dz = p.z - q.z; if (dx * dx + dz * dz < g2) return true; }
        return false;
      }
      function ok(np) {
        for (const p of np) if (Math.abs(p.x) > HW - M || Math.abs(p.z) > HH - M) return false;
        for (let i = 1; i < np.length; i += 2) if (near(np[i], np, i)) return false;
        return true;
      }
      function space(p) {   // free room straight ahead
        let d = 0;
        for (; d < 40; d += 2) {
          const q = { x: p.x + Math.cos(p.h) * d, z: p.z + Math.sin(p.h) * d, s: p.s + 1e6 };
          if (Math.abs(q.x) > HW - M || Math.abs(q.z) > HH - M) break;
          if (near(q, null, 0)) break;
        }
        return d;
      }
      const FEAT = {
        S: (sg) => [['a', R(8, 12), sg * R(70, 105) * D], ['s', R(0, 5)], ['a', R(8, 12), -sg * R(70, 105) * D]],
        hair: (sg) => [['s', R(3, 7)], ['a', R(6, 7), sg * R(172, 188) * D], ['s', R(3, 7)]],
        sweep: (sg) => [['a', R(24, 36), sg * R(45, 80) * D]],
        loop: (sg) => { const b = R(10, 30) * D, rf = R(5, 7), rb = R(9, 13); return [['a', rf, sg * (Math.PI / 2 + b)], ['a', rb, -sg * (Math.PI + 2 * b)], ['a', rf, sg * (Math.PI / 2 + b)]]; },
        wig: (sg) => [['a', R(12, 18), sg * R(30, 60) * D], ['a', R(12, 18), -sg * R(30, 60) * D]],
        str: () => [['s', R(6, 14)]]
      };
      const start = { x: -HW - 8, z: R(-HH * 0.45, HH * 0.45), h: R(-0.3, 0.3), s: 0 };
      addPts([start]); addPts(sim([['s', ENTRY]], start));
      const req = ['S', 'hair', 'sweep', 'loop'];
      for (let i = req.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = req[i]; req[i] = req[j]; req[j] = t; }
      const target = R(330, 400);
      const stack = [], fillers = ['S', 'wig', 'sweep', 'str', 'S'];
      const feats = [];
      let backtracks = 0, reqIdx = 0, guard = 0;
      while (guard++ < 200) {
        const last = pts[pts.length - 1];
        if (reqIdx >= req.length && last.s >= target) break;
        let key, isReq = false;
        if (reqIdx < req.length && (r() < 0.65 || last.s > target - 60)) { key = req[reqIdx]; isReq = true; }
        else key = fillers[Math.floor(r() * fillers.length)];
        let best = null, bestSc = -1e9;
        for (let c = 0; c < 10; c++) {
          const sg = r() < 0.5 ? 1 : -1;
          const np = sim([['s', R(1, 5)]].concat(FEAT[key](sg)), last);
          if (!ok(np)) continue;
          const e = np[np.length - 1];
          let dn = 40; for (let j = 0; j < pts.length; j += 3) { const q = pts[j]; const d = Math.hypot(e.x - q.x, e.z - q.z); if (d < dn) dn = d; }
          const sp = space(e);
          const sc = Math.min(sp, 22) + (sp < 10 ? -15 : 0) + Math.max(0, 10 - Math.abs(dn - 15) * 0.6) + r() * 10;
          if (sc > bestSc) { bestSc = sc; best = np; }
        }
        if (best) { stack.push({ n: best.length, isReq, key, s0: last.s }); addPts(best); if (isReq) reqIdx++; continue; }
        if (!isReq && r() < 0.5) continue;
        if (stack.length === 0 || backtracks > 25) break;
        const top = stack.pop(); removeLast(top.n); if (top.isReq) reqIdx--;
        backtracks++;
      }
      if (reqIdx < req.length) continue;
      const endp = sim([['s', 4]], pts[pts.length - 1]);
      if (!ok(endp)) continue;
      addPts(endp);
      const L = pts[pts.length - 1];
      const dx = L.x + Math.cos(L.h) * 5.2, dz = L.z + Math.sin(L.h) * 5.2;
      if (Math.abs(dx) > HW - 8 || Math.abs(dz) > HH - 8) continue;
      let denOk = true;
      for (const q of pts) { if (L.s - q.s < 14) break; if ((dx - q.x) ** 2 + (dz - q.z) ** 2 < 144) { denOk = false; break; } }
      if (!denOk) continue;
      const res = { pts: pts.slice(), len: L.s, den: { x: dx, z: dz }, feats: stack.map(s => ({ key: s.key, s0: s.s0 })) };
      found++;
      if (!bestRes || res.len > bestRes.len) bestRes = res;
      if (res.len >= 300 || found >= 8) break;
    }
    if (!bestRes) {
      // Safety net (never seen in testing): a fixed winding road.
      const ctrl = [[-68, -20], [-40, -24], [-30, -6], [-44, 10], [-30, 26], [-6, 24], [0, 4], [14, -20], [34, -22], [44, -4], [30, 12], [38, 26]];
      const c = new THREE.CatmullRomCurve3(ctrl.map(p => new V3(p[0] * mapW / 120, 0, p[1] * mapH / 80)));
      const sp = c.getSpacedPoints(600);
      const pts = sp.map((p, i) => ({ x: p.x, z: p.z, h: 0, s: i }));
      const L = pts[pts.length - 1], P2 = pts[pts.length - 3];
      const h = Math.atan2(L.z - P2.z, L.x - P2.x);
      bestRes = { pts, len: c.getLength(), den: { x: L.x + Math.cos(h) * 5.2, z: L.z + Math.sin(h) * 5.2 }, feats: [] };
    }
    return bestRes;
  }

  const rawRoad = generateRoad();
  // Random mirror so roads can enter from the left or the right edge.
  const mr = stream(5);
  const flipX = mr() < 0.5 ? -1 : 1, flipZ = mr() < 0.5 ? -1 : 1;
  const roadCtrl = [];
  {
    const P0 = rawRoad.pts;
    for (let i = 0; i < P0.length; i += 5) roadCtrl.push(new V3(P0[i].x * flipX, 0, P0[i].z * flipZ));
    const L = P0[P0.length - 1];
    roadCtrl.push(new V3(L.x * flipX, 0, L.z * flipZ));
    // walk 2.6 more units into the den yard
    const Lp = P0[P0.length - 3];
    const hx = (L.x - Lp.x) * flipX, hz = (L.z - Lp.z) * flipZ, hl = Math.hypot(hx, hz);
    roadCtrl.push(new V3(L.x * flipX + hx / hl * 1.3, 0, L.z * flipZ + hz / hl * 1.3));
    roadCtrl.push(new V3(L.x * flipX + hx / hl * 2.6, 0, L.z * flipZ + hz / hl * 2.6));
  }
  const denCenter = new V3(rawRoad.den.x * flipX, 0, rawRoad.den.z * flipZ);
  const road2D = new THREE.CatmullRomCurve3(roadCtrl, false, 'centripetal');
  const ROAD_LEN = road2D.getLength();
  const ROAD_STEP = 0.5;
  const road = road2D.getSpacedPoints(Math.round(ROAD_LEN / ROAD_STEP));   // dense centre line
  const roadCum = cumLen(road);
  const roadQuery = PolyIndex(road, roadCum, 4);
  const roadDir = road.map((p, i) => { const a = road[Math.max(0, i - 1)], b = road[Math.min(road.length - 1, i + 1)]; return new V3(b.x - a.x, 0, b.z - a.z).normalize(); });
  const roadFeatures = rawRoad.feats;   // for debugging: which pieces were used

  /* =====================================================================
     ROUTE: THE RIVER
     Many candidate rivers are tried; the best one crosses the road one to
     three times, at a good angle, on fairly straight road, never running
     alongside the road and never near the den.
     ===================================================================== */
  function generateRiver() {
    const rr = stream(6);
    const R = (a, b) => a + (b - a) * rr();
    const roadS = road.filter((_, i) => i % 4 === 0);           // every 2 units
    const roadSCum = cumLen(roadS);
    let best = null, bestScore = -1e9;
    for (let attempt = 0; attempt < 160; attempt++) {
      const vertical = rr() < 0.6;
      const along = vertical ? HH + PAD_Z + 6 : HW + PAD_X + 6;
      const side = vertical ? HW : HH;
      const n = 8;
      const base = R(-0.55, 0.55) * side, amp = R(5, 13), fr = R(0.6, 1.6), ph = R(0, TAU);
      const ctrl = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const a = -along + t * 2 * along;
        const lat = base + Math.sin(t * TAU * fr + ph) * amp + R(-3, 3);
        ctrl.push(vertical ? new V3(lat, 0, a) : new V3(a, 0, lat));
      }
      const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
      const rp = curve.getSpacedPoints(Math.round(curve.getLength() / 2));
      // crossings
      const cross = [];
      for (let i = 0; i < roadS.length - 1; i++) {
        const a = roadS[i], b = roadS[i + 1];
        for (let j = 0; j < rp.length - 1; j++) {
          const c = rp[j], d = rp[j + 1];
          const den = (b.x - a.x) * (d.z - c.z) - (b.z - a.z) * (d.x - c.x);
          if (Math.abs(den) < 1e-9) continue;
          const ua = ((c.x - a.x) * (d.z - c.z) - (c.z - a.z) * (d.x - c.x)) / den;
          const ub = ((c.x - a.x) * (b.z - a.z) - (c.z - a.z) * (b.x - a.x)) / den;
          if (ua >= 0 && ua < 1 && ub >= 0 && ub < 1) {
            const rx = b.x - a.x, rz = b.z - a.z, qx = d.x - c.x, qz = d.z - c.z;
            const sin = Math.abs(rx * qz - rz * qx) / (Math.hypot(rx, rz) * Math.hypot(qx, qz));
            cross.push({ s: roadSCum[i] + ua * (roadSCum[i + 1] - roadSCum[i]), sin, x: a.x + rx * ua, z: a.z + rz * ua });
          }
        }
      }
      if (cross.length < 1 || cross.length > 3) continue;
      let ok = true, score = 0;
      for (const c of cross) {
        if (c.sin < 0.6) ok = false;
        if (Math.abs(c.x) > HW - 6 || Math.abs(c.z) > HH - 6) ok = false;
        if (c.s < 22 || c.s > ROAD_LEN - 18) ok = false;
        // the road must be fairly straight across the bridge
        const i0 = Math.max(0, Math.round((c.s - 7) / ROAD_STEP)), i1 = Math.min(road.length - 1, Math.round((c.s + 7) / ROAD_STEP));
        if (roadDir[i0].dot(roadDir[i1]) < 0.8) ok = false;
        score += c.sin * 3;
      }
      for (let i = 0; i < cross.length; i++) for (let j = i + 1; j < cross.length; j++) if (Math.abs(cross[i].s - cross[j].s) < 40) ok = false;
      if (!ok) continue;
      // never run alongside the road
      for (let i = 0; i < roadS.length && ok; i++) {
        const sp = roadSCum[i];
        if (cross.some(c => Math.abs(c.s - sp) < 12)) continue;
        for (const q of rp) { if ((q.x - roadS[i].x) ** 2 + (q.z - roadS[i].z) ** 2 < (RIVER_HW + ROAD_HW + 3) ** 2) { ok = false; break; } }
      }
      if (!ok) continue;
      for (const q of rp) if (q.distanceTo(denCenter) < 16) { ok = false; break; }
      if (!ok) continue;
      score += (cross.length === 2 ? 10 : cross.length === 3 ? 7 : 4) + rr() * 2;
      if (score > bestScore) { bestScore = score; best = { curve, cross }; }
    }
    return best;
  }
  const riverGen = generateRiver();
  let river = null, riverCum = null, riverQuery = null;
  if (riverGen) {
    river = riverGen.curve.getSpacedPoints(Math.round(riverGen.curve.getLength() / 0.6));
    riverCum = cumLen(river);
    riverQuery = PolyIndex(river, riverCum, 4);
  }
  const riverDist = (x, z, maxR) => riverQuery ? riverQuery(x, z, maxR).d : Infinity;

  // Bridges: the stretch of road over the water, plus a little onto each bank.
  const bridges = [];
  if (riverGen) {
    for (const c of riverGen.cross) {
      let s0 = c.s, s1 = c.s;
      const wet = (s) => { const p = road2D.getPointAt(clamp(s / ROAD_LEN, 0, 1)); return riverDist(p.x, p.z, 20) < RIVER_HW + 2.2; };
      while (s0 > 0 && wet(s0)) s0 -= 0.25;
      while (s1 < ROAD_LEN && wet(s1)) s1 += 0.25;
      s0 -= 0.7; s1 += 0.7;
      bridges.push({ s0, s1, sc: c.s });
    }
    bridges.sort((a, b) => a.s0 - b.s0);
  }
  const onBridge = (s) => { for (const b of bridges) if (s > b.s0 && s < b.s1) return b; return null; };
