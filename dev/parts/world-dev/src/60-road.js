
  mark('road');

  /* =====================================================================
     COLLIDERS (what blocks tower building)
     ===================================================================== */
  const colGrid = new Map(), CG = 4;
  const ckey = (i, j) => i * 10007 + j;
  function addCollider(x, z, r, reason) {
    const c = { x, z, r, reason };
    for (let i = Math.floor((x - r) / CG); i <= Math.floor((x + r) / CG); i++)
      for (let j = Math.floor((z - r) / CG); j <= Math.floor((z + r) / CG); j++) {
        const k = ckey(i, j); let b = colGrid.get(k); if (!b) colGrid.set(k, b = []); b.push(c);
      }
    return c;
  }
  function colliderHit(x, z, r, scale) {
    scale = scale === undefined ? 1 : scale;
    const i0 = Math.floor((x - r - 6) / CG), i1 = Math.floor((x + r + 6) / CG);
    const j0 = Math.floor((z - r - 6) / CG), j1 = Math.floor((z + r + 6) / CG);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const b = colGrid.get(ckey(i, j)); if (!b) continue;
      for (const c of b) { const dx = c.x - x, dz = c.z - z, rr = c.r * scale + r; if (dx * dx + dz * dz < rr * rr) return c; }
    }
    return null;
  }
  const inMap = (x, z, m) => Math.abs(x) < HW - (m || 0) && Math.abs(z) < HH - (m || 0);

  /* =====================================================================
     THE ROAD SURFACE
     A ribbon with 11 vertices across: soft crumbly edges that dip into the
     ground, UVs for the clay texture (ruts are painted into it), vertex
     colour for big-scale variation, damp patches and mud round puddles.
     ===================================================================== */
  const rrng = stream(9);
  const RR = (a, b) => a + (b - a) * rrng();
  // puddles first (the road darkens around them)
  const puddles = [];
  for (let tries = 0; tries < 60 && puddles.length < 5; tries++) {
    const s = RR(24, ROAD_LEN - 16);
    if (bridges.some(b => s > b.s0 - 9 && s < b.s1 + 9)) continue;
    if (puddles.some(p => Math.abs(p.s - s) < 28)) continue;
    const i = Math.round(s / ROAD_STEP), p = road[i], d = roadDir[i];
    if (!inMap(p.x, p.z, 4)) continue;
    const lat = (rrng() < 0.5 ? -1 : 1) * RR(0.25, 0.6) * ROAD_HW;
    puddles.push({ s, x: p.x - d.z * lat, z: p.z + d.x * lat, rx: RR(0.8, 1.5), rz: RR(0.5, 0.85), ang: Math.atan2(d.z, d.x) });
  }
  const OFF = [-1.22, -1.0, -0.8, -0.56, -0.3, 0, 0.3, 0.56, 0.8, 1.0, 1.22];
  const roadRanges = [];
  {
    let a = 0;
    for (const b of bridges) { roadRanges.push([a, b.s0 + 0.5]); a = b.s1 - 0.5; }
    roadRanges.push([a, ROAD_LEN]);
  }
  const roadGeo = (function () {
    const pos = [], uv = [], col = [], idx = [];
    let vbase = 0;
    for (const [sa, sb] of roadRanges) {
      const i0 = Math.max(0, Math.floor(sa / ROAD_STEP)), i1 = Math.min(road.length - 1, Math.ceil(sb / ROAD_STEP));
      let rows = 0;
      for (let i = i0; i <= i1; i++) {
        const p = road[i], d = roadDir[i], s = roadCum[i];
        const nx = -d.z, nz = d.x;
        const eL = noiseA(s * 0.31, 3.1) * 0.16 + noiseB(s * 1.3, 7.7) * 0.06;
        const eR = noiseA(s * 0.29, 9.4) * 0.16 + noiseB(s * 1.2, 1.3) * 0.06;
        const big = 0.93 + noiseC(p.x * 0.05, p.z * 0.05) * 0.1;
        for (const k of OFF) {
          let f = k;
          if (Math.abs(k) >= 0.99) f = Math.sign(k) * (Math.abs(k) + (k < 0 ? eL : eR));
          const x = p.x + nx * f * ROAD_HW, z = p.z + nz * f * ROAD_HW;
          const y = heightAt(x, z) + (Math.abs(k) > 1.1 ? -0.04 : 0.05);
          pos.push(x, y, z);
          uv.push((k + 1.22) / 2.44, s / ROAD_TILE);
          let c = big;
          if (Math.abs(k) > 1.1) c *= 0.8;
          // damp near water and around puddles
          const dv = dRiverAt(x, z);
          c *= 1 - 0.25 * (1 - smooth(RIVER_HW + 2, RIVER_HW + 9, dv));
          for (const pd of puddles) { const dd = Math.hypot(x - pd.x, z - pd.z); if (dd < pd.rx * 2.2) c *= lerp(0.62, 1, smooth(pd.rx * 0.6, pd.rx * 2.2, dd)); }
          const damp = smooth(0.35, 0.7, noiseB(x * 0.12 + 40, z * 0.12));
          c *= 1 - damp * 0.12;
          col.push(c, c * (1 - damp * 0.03), c * (1 - damp * 0.05));
        }
        rows++;
      }
      const W = OFF.length;
      for (let r = 0; r < rows - 1; r++) for (let k = 0; k < W - 1; k++) {
        const a = vbase + r * W + k, b = a + W;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
      vbase += rows * W;
    }
    const g = makeGeo(pos, null, uv, col, null, idx);
    return g;
  })();
  addMesh(roadGeo, matRoad, false, true, 'road');

  // puddles: irregular glossy discs sitting in the ruts
  (function () {
    const geos = [];
    for (const pd of puddles) {
      const pos = [pd.x, heightAt(pd.x, pd.z) + 0.085, pd.z], nor = [0, 1, 0], idx = [];
      const n = 18;
      for (let k = 0; k < n; k++) {
        const a = k / n * TAU;
        const wob = 1 + noiseA(Math.cos(a) * 1.5 + pd.s, Math.sin(a) * 1.5) * 0.35;
        const lx = Math.cos(a) * pd.rx * wob, lz = Math.sin(a) * pd.rz * wob;
        const x = pd.x + lx * Math.cos(pd.ang) - lz * Math.sin(pd.ang), z = pd.z + lx * Math.sin(pd.ang) + lz * Math.cos(pd.ang);
        pos.push(x, heightAt(x, z) + 0.08, z); nor.push(0, 1, 0);
        idx.push(0, 1 + ((k + 1) % n), 1 + k);
      }
      geos.push(makeGeo(pos, nor, null, null, null, idx));
    }
    if (geos.length) addMesh(merge(geos), matPuddle, false, true, 'puddles');
  })();

  // road edge dressing: stretches of half-buried stones and arching roots
  const rockParts = T.rock.map(g => [{ geo: g, mat: matStone, cast: true }]);
  const rootParts = T.root.map(g => [{ geo: g, mat: matBark, cast: true }]);
  for (const side of [-1, 1]) {
    let s = 3, type = 'none', until = 0;
    while (s < ROAD_LEN - 7) {
      if (s >= until) { const r = rrng(); type = r < 0.4 ? 'stones' : r < 0.5 ? 'roots' : 'none'; until = s + RR(5, 14); }
      if (bridges.some(b => s > b.s0 - 1.5 && s < b.s1 + 1.5) || type === 'none') { s += 1; continue; }
      const i = Math.round(s / ROAD_STEP), p = road[i], d = roadDir[i];
      if (type === 'stones') {
        const off = (ROAD_HW + RR(0.05, 0.4)) * side;
        const x = p.x - d.z * off, z = p.z + d.x * off, sc = RR(0.2, 0.42);
        const k = Math.floor(rrng() * 4);
        addInstance('rock' + k, rockParts[k], trs(x, heightAt(x, z) - sc * 0.15, z, RR(-0.2, 0.2), RR(0, TAU), RR(-0.2, 0.2), sc, sc * RR(0.8, 1.2), sc), [C(0xffffff).multiplyScalar(RR(0.85, 1.05))]);
        s += RR(0.6, 1.3);
      } else {
        const off = (ROAD_HW + RR(0.4, 0.9)) * side;
        const x = p.x - d.z * off, z = p.z + d.x * off, sc = RR(0.8, 1.25);
        const k = Math.floor(rrng() * 3);
        addInstance('root' + k, rootParts[k], trs(x, heightAt(x, z), z, 0, -Math.atan2(d.z, d.x) + RR(-0.5, 0.5), 0, sc), [C(0xffffff).multiplyScalar(RR(1.1, 1.45))]);
        s += RR(1.4, 2.6);
      }
    }
  }
