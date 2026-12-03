
  mark('tail');

  /* =====================================================================
     GROUND COLOURS (now that we know where the trees are)
     moss and olive patches, bare dirt, lighter grass in the clearings by
     the road, trampled earth on the shoulders, mud and damp on the river
     banks, dark undergrowth under the canopy, dirt on steep slopes.
     ===================================================================== */
  (function colourTerrain() {
    const col = terrainGeo.attributes.color, nrm = terrainGeo.attributes.normal;
    const c = new THREE.Color();
    const K = {
      mossA: C(0x3b5628), mossB: C(0x4c6a2c), olive: C(0x68743a), dirt: C(0x5e4a30),
      clear: C(0x67853c), clear2: C(0x7a8d44), trampled: C(0x6e5638), mud: C(0x4a3b29), bed: C(0x2b3526),
      under: C(0x22342a), rock: C(0x5c5444), den: C(0x75603f), litter: C(0x5d5532)
    };
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, x = X0 + i * RES, z = Z0 + j * RES, h = Hg[k];
      const dR = dRoadG[k], dV = dRivG[k];
      const n1 = noiseA(x * 0.06 + 31, z * 0.06 - 17), n2 = noiseB(x * 0.11 - 5, z * 0.11 + 9), n3 = noiseC(x * 0.17 + 2, z * 0.17 + 40);
      c.copy(K.mossA).lerp(K.mossB, smooth(-0.4, 0.5, n1));
      c.lerp(K.olive, smooth(0.15, 0.6, n2) * 0.5);
      c.lerp(K.dirt, smooth(0.35, 0.7, n3) * 0.65);
      // leaf litter: big soft brown-olive patches
      const lit = smooth(0.1, 0.6, noiseB(x * 0.045 + 90, z * 0.045 - 40));
      c.lerp(K.litter, lit * 0.45);
      // clearings by the road read lighter and warmer (good building ground)
      const clr = 1 - smooth(5, 13, dR);
      c.lerp(n2 > 0 ? K.clear2 : K.clear, clr * 0.45);
      // trampled shoulders
      c.lerp(K.trampled, (1 - smooth(ROAD_HW + 0.2, ROAD_HW + 2.4 + n3 * 0.6, dR)) * 0.85);
      // river: mud banks, dark bed
      if (river) {
        const wy = waterAt(sRivG[k]);
        c.lerp(K.mud, (1 - smooth(RIVER_HW - 0.2, RIVER_HW + 2.5, dV)) * 0.85);
        if (h < wy) c.lerp(K.bed, 0.8);
        const damp = 1 - smooth(RIVER_HW + 1, RIVER_HW + 8, dV);
        c.multiplyScalar(1 - damp * 0.22);
      }
      // canopy shade and undergrowth
      const sh = Math.min(1, shadeAt(x, z));
      c.lerp(K.under, sh * 0.55);
      // steep slopes show dirt and rock
      const ny = nrm.getY(k);
      c.lerp(n3 > 0 ? K.rock : K.dirt, smooth(0.9, 0.7, ny) * 0.7);
      // den yard
      const dd = Math.hypot(x - denCenter.x, z - denCenter.z);
      c.lerp(K.den, (1 - smooth(3.5, 6.5, dd + n2 * 1.5)) * 0.8);
      // outside the map: darker forest floor
      const e = Math.max(Math.abs(x) - HW, Math.abs(z) - HH);
      c.multiplyScalar(1 - smooth(0, 14, e) * 0.3);
      col.setXYZ(k, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  })();
  const terrainMesh = addMesh(terrainGeo, matTerrain, false, true, 'terrain');

  /* =====================================================================
     THE PATH THE CATS WALK
     Road centre line with y = top of the road surface (arching bridges).
     ===================================================================== */
  function surfaceY(s) {
    const p = road2D.getPointAt(clamp(s / ROAD_LEN, 0, 1));
    const b = onBridge(s);
    if (b) return { p, y: bridgeTop(b, s) };
    return { p, y: heightAt(p.x, p.z) + 0.05 };
  }
  const pathPts = [];
  for (let s = 0; s < ROAD_LEN; s += 1.5) { const q = surfaceY(s); pathPts.push(new V3(q.p.x, q.y, q.p.z)); }
  { const q = surfaceY(ROAD_LEN); pathPts.push(new V3(q.p.x, q.y, q.p.z)); }
  const path = new THREE.CatmullRomCurve3(pathPts, false, 'centripetal');
  path.arcLengthDivisions = Math.ceil(ROAD_LEN * 4);
  const pathLength = path.getLength();

  /* =====================================================================
     CAN A TOWER STAND HERE?
     ===================================================================== */
  function isBuildable(x, z, radius) {
    radius = radius === undefined ? 1 : radius;
    if (!(Math.abs(x) <= HW - radius && Math.abs(z) <= HH - radius)) return { ok: false, reason: 'bounds' };
    if (Math.hypot(x - denCenter.x, z - denCenter.z) < 6.6 + radius) return { ok: false, reason: 'den' };
    const rq = roadQuery(x, z, ROAD_HW + radius + 2);
    if (rq.i >= 0 && rq.d < ROAD_HW + 0.35 + radius) return { ok: false, reason: 'road' };
    if (riverQuery) { const vq = riverQuery(x, z, RIVER_HW + radius + 3); if (vq.i >= 0 && vq.d < RIVER_HW + 0.9 + radius) return { ok: false, reason: 'water' }; }
    const c = colliderHit(x, z, radius * 0.75);
    if (c) return { ok: false, reason: c.reason };
    const h0 = heightAt(x, z);
    let lo = h0, hi = h0;
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, h = heightAt(x + Math.cos(a) * radius, z + Math.sin(a) * radius); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (hi - lo > 0.55 + radius * 0.3) return { ok: false, reason: 'steep' };
    return { ok: true, reason: '' };
  }

  /* =====================================================================
     ANIMATION (call every frame)
     ===================================================================== */
  function update(dt, t) {
    timeU.value = t;
    if (waterMat) waterMat.uniforms.uTime.value = t;
    fireflyMat.uniforms.uTime.value = t;
    haloMat.uniforms.uTime.value = t;
    mistMat.uniforms.uTime.value = t;
    for (let i = 0; i < pointLights.length; i++) {
      const pl = pointLights[i];
      const f = pl.userData.flicker ? 0.86 + 0.08 * Math.sin(t * 11.3 + i * 3.1) + 0.06 * Math.sin(t * 23.7 + i) : 0.85 + 0.15 * Math.sin(t * 1.1 + i * 2.0);
      pl.intensity = pl.userData.base * f;
    }
  }

  // Free everything (for "restart with a new road").
  function dispose() {
    scene.remove(root);
    const seen = new Set();
    root.traverse((o) => {
      if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      if (o.material && !seen.has(o.material)) { seen.add(o.material); o.material.dispose(); }
      if (o.dispose && o.isInstancedMesh) o.dispose();
    });
    for (const t of [foliageTex, roadTex, barkTex, woodTex, stoneTex, groundTex]) t.dispose();
    if (sun.shadow && sun.shadow.map) sun.shadow.map.dispose();
    scene.fog = null; scene.background = null;
  }

  mark('end');
  const buildMs = (typeof performance !== 'undefined') ? Math.round(performance.now() - t0) : 0;
  return {
    path,
    pathLength,
    heightAt,
    isBuildable,
    denPosition: new V3(denCenter.x, denH, denCenter.z),
    spawnPosition: path.getPoint(0),
    bounds: { minX: -HW, maxX: HW, minZ: -HH, maxZ: HH },
    update,
    // extras (optional to use)
    group: root,
    dispose,
    sun,
    debug: {
      bridges: bridges.map(b => { const s = (b.s0 + b.s1) / 2, p = roadPt(s), d = roadDr(s); return { x: p.x, y: bridgeTop(b, s), z: p.z, dx: d.x, dz: d.z, span: b.s1 - b.s0, ground: heightAt(p.x, p.z), water: river ? waterAt(riverQuery(p.x, p.z, 20).s) : null }; }),
      ruins: ruinSites.map(r => ({ x: r.x, z: r.z, y: heightAt(r.x, r.z) })),
      denFront: { x: denFwd.x, z: denFwd.z },
      river: river ? river.filter((_, i) => i % 15 === 0).map((p, k) => ({ x: +p.x.toFixed(1), z: +p.z.toFixed(1), w: +waterY[k * 15].toFixed(2), g: +heightAt(p.x, p.z).toFixed(2), g2: +heightAt(p.x + 2, p.z).toFixed(2) })) : [],
      shrooms: shroomSpots.slice(0, 20),
      fernSpot
    },
    stats: { buildMs, timings: buildMarks, instStats, roadFeatures: roadFeatures.map(f => f.key), bridges: bridges.length, lights: pointLights.length, counts }
  };
}
