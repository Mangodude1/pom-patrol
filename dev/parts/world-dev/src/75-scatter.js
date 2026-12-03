
  mark('scatter');

  /* =====================================================================
     SCATTERING THE JUNGLE
     Rules (all distances from the road centre line):
       < 3.6     only road-edge stones, roots and grass
       3.6 - 9   buildable clearings: grass, a few ferns, small rocks,
                 the odd bush and mushroom ring
       9 - 16    jungle thickens
       > 16 and the map edges: dense jungle, giant trees
     Tall things are also kept from hiding the road from the default
     camera (which looks towards -z).
     ===================================================================== */
  const srng = stream(14);
  const SR = (a, b) => a + (b - a) * srng();
  const pick = (arr) => arr[Math.floor(srng() * arr.length)];
  const EXT_X = HW + PAD_X - 3, EXT_Z = HH + PAD_Z - 3;
  // shade map: how much canopy is overhead (darkens the ground, attracts ferns)
  const SH_RES = 1.6, SHX = Math.ceil(2 * EXT_X / SH_RES) + 1, SHZ = Math.ceil(2 * EXT_Z / SH_RES) + 1;
  const shade = new Float32Array(SHX * SHZ);
  function addShade(x, z, r, w) {
    const i0 = Math.max(0, Math.floor((x - r + EXT_X) / SH_RES)), i1 = Math.min(SHX - 1, Math.ceil((x + r + EXT_X) / SH_RES));
    const j0 = Math.max(0, Math.floor((z - r + EXT_Z) / SH_RES)), j1 = Math.min(SHZ - 1, Math.ceil((z + r + EXT_Z) / SH_RES));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = -EXT_X + i * SH_RES - x, dz = -EXT_Z + j * SH_RES - z, d = Math.hypot(dx, dz);
      if (d < r) shade[j * SHX + i] += w * (1 - smooth(r * 0.4, r, d));
    }
  }
  function shadeAt(x, z) {
    const fx = clamp((x + EXT_X) / SH_RES, 0, SHX - 1.001), fz = clamp((z + EXT_Z) / SH_RES, 0, SHZ - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * SHX + i;
    return Math.min(1.5, lerp(lerp(shade[k], shade[k + 1], u), lerp(shade[k + SHX], shade[k + SHX + 1], u), v));
  }
  function edgeDist(x, z) { return Math.min(HW - Math.abs(x), HH - Math.abs(z)); }
  // jungle density 0..1 at a spot
  function jungle(x, z, dr) {
    const e = edgeDist(x, z);
    if (e < 0) return dr < 7 ? 0 : 1;
    let j = smooth(8, 17, dr);
    if (e < 9) j = Math.max(j, smooth(9, 1, e) * smooth(5, 9.5, dr));
    j *= 0.75 + 0.5 * smooth(-0.3, 0.4, noiseB(x * 0.05 + 7, z * 0.05 - 3));   // patchy
    return clamp(j, 0, 1);
  }
  function blocksView(x, z, H, R) {
    if (edgeDist(x, z) < -4 && z < -HH) return false;   // far side, behind the map
    for (let k = H * 0.3; k <= H; k += 1.0) {
      const pz = z - k * 1.0;
      for (const ox of [-R * 0.6, 0, R * 0.6]) {
        if (dRoadAt(x + ox, pz) < ROAD_HW + R * 0.6) return true;
      }
      if (Math.hypot(x - denCenter.x, pz - denCenter.z) < 5 + R * 0.6) return true;
    }
    return false;
  }
  const denClear = (x, z, r) => Math.hypot(x - denCenter.x, z - denCenter.z) < 8.5 + r;
  function jitterGrid(step, fn) {
    for (let z = -EXT_Z; z <= EXT_Z; z += step) for (let x = -EXT_X; x <= EXT_X; x += step) {
      const px = x + SR(-0.45, 0.45) * step, pz = z + SR(-0.45, 0.45) * step;
      fn(px, pz);
    }
  }
  const leafTints = [C(0xffffff), C(0xe8f2dc), C(0xfff4d6), C(0xdcecec), C(0xf2f0d0), C(0xfff0b8), C(0xc4dcd4), C(0xd8e8c0)];
  const tintWarm = C(0xfff0b0), tintCool = C(0xc8e0d8);
  // neighbouring trees share a hue (patches of olive and teal canopy), plus a little noise
  const leafTint = (x, z) => {
    const n = x === undefined ? SR(-1, 1) : noiseA(x * 0.035 + 50, z * 0.035 - 20) * 1.6;
    const t = tmpC.copy(C(0xffffff));
    if (n > 0) t.lerp(tintWarm, Math.min(1, n)); else t.lerp(tintCool, Math.min(1, -n));
    return t.clone().multiplyScalar(SR(0.8, 1.08)).multiply(pick(leafTints).clone().lerp(C(0xffffff), 0.5));
  };
  const barkTint = () => C(0xffffff).multiplyScalar(SR(0.8, 1.1));
  const partsCache = new Map();
  const partsOf = (key, tpl, cast) => {
    const k = key + (cast ? '' : ':noshadow');
    if (!partsCache.has(k)) {
      const p = [];
      if (tpl.bark) p.push({ geo: tpl.bark, mat: matBark, cast });
      if (tpl.leaves) p.push({ geo: tpl.leaves, mat: matFoliage, cast });
      partsCache.set(k, p);
    }
    return partsCache.get(k);
  };
  function plantTree(kind, idx, x, z, sc, colR) {
    const tpl = T[kind][idx];
    const y = heightAt(x, z) - 0.15 * sc;
    const m = trs(x, y, z, SR(-0.04, 0.04), SR(0, TAU), SR(-0.04, 0.04), sc, sc * SR(0.92, 1.1), sc);
    const tints = [];
    // a natural vignette: the jungle beyond the map edge and deep in the thickets is darker
    const dark = 1 - 0.38 * smooth(0, 18, -edgeDist(x, z)) - 0.1 * smooth(14, 24, dRoadAt(x, z));
    if (tpl.bark) tints.push(barkTint().multiplyScalar(dark));
    if (tpl.leaves) tints.push(leafTint(x, z).multiplyScalar(dark));
    // far outside the map and bushes: no shadow casting (saves a lot of triangles)
    const cast = kind !== 'bush' && edgeDist(x, z) > -8;
    addInstance(kind + idx + (cast ? '' : 'n'), partsOf(kind + idx, tpl, cast), m, tints);
    addCollider(x, z, colR * sc, 'tree');
    addShade(x, z, tpl.crownR * sc * 1.2, kind === 'bush' ? 0.35 : 0.8);
  }
  const counts = {};
  const bump = (k) => { counts[k] = (counts[k] || 0) + 1; };

  // 1. giant buttress trees
  jitterGrid(10, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z), out = edgeDist(x, z) < 0;
    if (dv < RIVER_HW + 5 || denClear(x, z, 5)) return;
    if (z > HH - 22 || edgeDist(x, z) < -18) return;     // keep the camera side low
    if (!out && dr < 13.5) return;
    if (out && dr < 9) return;
    if (srng() > (out ? 0.7 : 0.55) * jungle(x, z, dr)) return;
    const sc = SR(0.85, 1.15);
    if (blocksView(x, z, 14 * sc, 5.5 * sc)) return;
    if (colliderHit(x, z, 3)) return;
    plantTree('giant', Math.floor(srng() * 3), x, z, sc, 1.6); bump('giant');
  });
  // 2. gnarled dead trees (a few, some close to the road for mood)
  jitterGrid(9, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z), out = edgeDist(x, z) < 0;
    if (dv < RIVER_HW + 3 || denClear(x, z, 3) || dr < 6.5) return;
    const p = out ? 0.1 : (dr < 14 ? 0.16 : 0.08);
    if (srng() > p) return;
    const sc = SR(0.85, 1.15);
    if (blocksView(x, z, 7.5 * sc, 3 * sc) || colliderHit(x, z, 1.5)) return;
    plantTree('dead', Math.floor(srng() * 3), x, z, sc, 0.7); bump('dead');
  });
  // 3. palms: love the river banks
  jitterGrid(5, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z), out = edgeDist(x, z) < 0;
    if (dv < RIVER_HW + 1.8 || denClear(x, z, 3) || dr < 6.5) return;
    let p = (dv < RIVER_HW + 10 ? 0.42 : 0) + (out ? 0.12 : 0.1 * jungle(x, z, dr));
    if (srng() > p) return;
    const sc = SR(0.85, 1.15);
    if (blocksView(x, z, 8.5 * sc, 3.6 * sc) || colliderHit(x, z, 1.4)) return;
    plantTree('palm', Math.floor(srng() * 3), x, z, sc, 0.6); bump('palm');
  });
  // 4. broadleaf trees
  jitterGrid(4, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z), out = edgeDist(x, z) < 0;
    if (dv < RIVER_HW + 2.5 || denClear(x, z, 2.5) || dr < 8.5) return;
    if (srng() > jungle(x, z, dr) * (out ? (edgeDist(x, z) < -18 ? 0.45 : 0.75) : 0.7)) return;
    const sc = SR(0.8, 1.2);
    const idx = z > HH - 6 ? 2 + Math.floor(srng() * 2) : Math.floor(srng() * 4);
    const tpl = T.tree[idx];
    if (blocksView(x, z, tpl.H * sc, tpl.crownR * sc) || colliderHit(x, z, 1.6)) return;
    plantTree('tree', idx, x, z, sc, 0.8); bump('tree');
  });
  // 5. bushes: fill the understorey, a few in the clearings
  jitterGrid(2.6, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z), out = edgeDist(x, z) < 0;
    if (edgeDist(x, z) < -16) return;
    if (dv < RIVER_HW + 1.5 || denClear(x, z, 1) || dr < 5.2) return;
    const j = jungle(x, z, dr);
    const p = out ? 0.5 : (dr < 9 ? 0.035 : 0.12 + 0.5 * j);
    if (srng() > p) return;
    if (colliderHit(x, z, 0.9)) return;
    plantTree('bush', Math.floor(srng() * 3), x, z, SR(0.75, 1.3), 0.95); bump('bush');
  });
  // 6. fallen mossy logs
  jitterGrid(10, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z);
    if (dv < RIVER_HW + 3 || denClear(x, z, 3) || dr < 7 || edgeDist(x, z) < -6) return;
    if (srng() > 0.5) return;
    if (colliderHit(x, z, 2.6) || slopeAt(x, z, 2) > 0.3) return;
    const k = Math.floor(srng() * 2), yaw = SR(0, TAU);
    addInstance('log' + k, [{ geo: T.log[k], mat: matBark, cast: true }], trs(x, heightAt(x, z) - 0.15, z, 0, yaw, 0, 1), [barkTint()]);
    addCollider(x, z, 2.2, 'tree'); bump('log');
  });
  // 7. rocks in small groups (more on the river banks)
  jitterGrid(6.5, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z);
    if (dr < 4.5 || denClear(x, z, 1)) return;
    const bank = dv > RIVER_HW + 0.5 && dv < RIVER_HW + 5;
    if (srng() > (bank ? 0.6 : dr < 12 ? 0.3 : 0.2)) return;
    const n = 1 + Math.floor(srng() * 3);
    for (let r = 0; r < n; r++) {
      const rx = x + SR(-1.6, 1.6), rz = z + SR(-1.6, 1.6);
      const sc = r === 0 ? SR(0.6, 1.3) : SR(0.3, 0.7);
      if (dRoadAt(rx, rz) < 4.2 || colliderHit(rx, rz, sc * 0.8)) continue;
      const k = Math.floor(srng() * 4);
      addInstance('rock' + k, rockParts[k], trs(rx, heightAt(rx, rz) - sc * 0.2, rz, SR(-0.2, 0.2), SR(0, TAU), SR(-0.2, 0.2), sc), [C(0xffffff).multiplyScalar(SR(0.85, 1.05))]);
      if (sc > 0.45) addCollider(rx, rz, sc * 1.0, 'rock');
      bump('rock');
    }
  });
  // 7b. rocky outcrops on steep ground (cliffs of the river gorge, rim hills)
  jitterGrid(3, (x, z) => {
    const sl = slopeAt(x, z, 1.5);
    if (sl < 0.55 || dRoadAt(x, z) < 5 || dRiverAt(x, z) < RIVER_HW + 0.5 || denClear(x, z, 1)) return;
    if (srng() > 0.55) return;
    const sc = SR(0.7, 1.6), k = Math.floor(srng() * 2);
    addInstance('rock' + k, rockParts[k], trs(x, heightAt(x, z) - sc * 0.3, z, SR(-0.4, 0.4), SR(0, TAU), SR(-0.4, 0.4), sc, sc * SR(0.8, 1.3), sc), [C(0xffffff).multiplyScalar(SR(0.75, 1.0))]);
    addCollider(x, z, sc, 'rock');
    bump('rock');
  });
  // 8. ferns (do not block building)
  const fernLog = [];
  const fernParts = T.fern.map(g => [{ geo: g, mat: matFoliage, cast: false }]);
  jitterGrid(1.6, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z), out = edgeDist(x, z) < 0;
    if (dr < 3.7 || dv < RIVER_HW + 0.9 || denClear(x, z, -1.5) || edgeDist(x, z) < -14) return;
    const sh = shadeAt(x, z);
    let p = dr < 9 ? 0.05 : 0.07 + 0.25 * jungle(x, z, dr) + 0.15 * Math.min(1, sh);
    if (dv < RIVER_HW + 6) p += 0.25;
    if (out) p = 0.2 + 0.1 * Math.min(1, sh);
    if (srng() > p) return;
    if (colliderHit(x, z, 0.1, 0.5)) return;
    const k = Math.floor(srng() * 3), sc = SR(0.7, 1.25) * (dr < 9 ? 0.8 : 1);
    if (dr > 6 && dr < 16 && inMap(x, z, 6) && fernLog.length < 600) fernLog.push({ x, z, dr });
    addInstance('fern' + k, fernParts[k], trs(x, heightAt(x, z) - 0.05, z, SR(-0.08, 0.08), SR(0, TAU), SR(-0.08, 0.08), sc), [leafTint()]);
    bump('fern');
  });
  // 9. elephant ears
  const earParts = T.ear.map(g => [{ geo: g, mat: matFoliage, cast: true }]);
  jitterGrid(3.4, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z), out = edgeDist(x, z) < 0;
    if (dr < 5.5 || dv < RIVER_HW + 1.2 || denClear(x, z, 0) || edgeDist(x, z) < -14) return;
    let p = dv < RIVER_HW + 7 ? 0.35 : 0.04 + 0.2 * jungle(x, z, dr);
    if (out) p = 0.15;
    if (srng() > p || colliderHit(x, z, 0.3, 0.6)) return;
    const k = Math.floor(srng() * 2), sc = SR(0.8, 1.3);
    addInstance('ear' + k, earParts[k], trs(x, heightAt(x, z) - 0.05, z, 0, SR(0, TAU), 0, sc), [leafTint()]);
    bump('ear');
  });
  // 10. grass tufts: road shoulders, clearings, river banks
  const grassParts = T.grass.map(g => [{ geo: g, mat: matFoliage, cast: false }]);
  jitterGrid(1.25, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z), out = edgeDist(x, z) < 0;
    if (dr < ROAD_HW + 0.55 || dv < RIVER_HW + 0.4 || edgeDist(x, z) < -12) return;
    const patch = smooth(0.0, 0.5, noiseC(x * 0.09 + 13, z * 0.09 + 77));
    let p = dr < ROAD_HW + 3 ? 0.5 : dr < 12 ? 0.08 + 0.55 * patch : 0.06;
    if (dv < RIVER_HW + 4) p += 0.4;
    if (out) p = 0.08;
    if (Math.hypot(x - denCenter.x, z - denCenter.z) < 4.5) p = 0;
    if (srng() > p || colliderHit(x, z, 0.1, 0.6)) return;
    const k = dv < RIVER_HW + 5 ? 1 : Math.floor(srng() * 3), sc = SR(0.8, 1.3);
    addInstance('grass' + k, grassParts[k], trs(x, heightAt(x, z) - 0.03, z, 0, SR(0, TAU), 0, sc), [leafTint()]);
    bump('grass');
  });
  // 11. glowing mushroom rings: near tree roots, logs and ruins
  const shroomParts = T.shroom.map(t => [{ geo: t.stems, mat: matPlain, cast: false }, { geo: t.caps, mat: matGlow, cast: false }]);
  const shroomColors = [C(0xbfe8a0), C(0xffc070), C(0xa8e0b8), C(0xf0d890)];
  const shroomSpots = [];
  jitterGrid(4.5, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z), out = edgeDist(x, z) < -6;
    if (dr < 4.2 || dv < RIVER_HW + 1 || denClear(x, z, 0) || out) return;
    const sh = shadeAt(x, z);
    const nearRuin = ruinSites.some(r => Math.hypot(r.x - x, r.z - z) < 7);
    const p = 0.05 + 0.18 * Math.min(1, sh) + (nearRuin ? 0.4 : 0);
    if (srng() > p || colliderHit(x, z, 0.4, 0.7)) return;
    const k = Math.floor(srng() * 3), sc = SR(0.9, 1.5);
    const col = pick(shroomColors);
    addInstance('shroom' + k, shroomParts[k], trs(x, heightAt(x, z), z, 0, SR(0, TAU), 0, sc), [C(0xffffff), col.clone()]);
    shroomSpots.push({ x, z, dr, col });
    glowSpots.push({ x, y: heightAt(x, z) + 0.35, z, size: 1.6 * sc, color: col.clone().multiplyScalar(0.8) });
    bump('shroom');
  });
  // up to three of the most visible mushroom rings get a real (soft) light
  {
    const vis = shroomSpots.filter(s => s.dr > 4.5 && s.dr < 12 && inMap(s.x, s.z, 3)).sort((a, b) => a.dr - b.dr);
    const chosen = [];
    for (const s of vis) {
      if (chosen.length >= 3 || lights.length >= 6) break;
      if (chosen.some(c => Math.hypot(c.x - s.x, c.z - s.z) < 25)) continue;
      chosen.push(s);
      lights.push({ x: s.x, y: heightAt(s.x, s.z) + 0.6, z: s.z, color: s.col.getHex(), intensity: 3.5, dist: 6.5 });
    }
  }
  // fireflies gather where it is shady and near water
  const fireflySeeds = [];
  jitterGrid(3, (x, z) => {
    const dr = dRoadAt(x, z), dv = dRiverAt(x, z);
    if (edgeDist(x, z) < -10 || dr < 3) return;
    const p = 0.1 + 0.25 * Math.min(1, shadeAt(x, z)) + (dv < RIVER_HW + 6 ? 0.3 : 0);
    if (srng() < p) fireflySeeds.push(new V3(x + SR(-1, 1), heightAt(x, z) + SR(0.4, 2.6), z + SR(-1, 1)));
  });

  // the lushest fern patch (for the close-up preview camera)
  let fernSpot = null, fernBest = -1;
  for (const f of fernLog) {
    let n = 0; for (const g of fernLog) if (Math.abs(g.x - f.x) < 4 && Math.abs(g.z - f.z) < 4) n++;
    if (n > fernBest) { fernBest = n; fernSpot = f; }
  }
  flushInstances();
