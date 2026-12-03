
  mark('terrain');

  /* =====================================================================
     TERRAIN HEIGHTS
     base hills + jungle mounds away from the road + hills rising around the
     map edge, then the river valley is carved and the road is flattened
     into the ground with soft shoulders. The den sits on a flat pad.
     ===================================================================== */
  const X0 = -HW - PAD_X, Z0 = -HH - PAD_Z;
  const NX = Math.round((mapW + 2 * PAD_X) / RES) + 1, NZ = Math.round((mapH + 2 * PAD_Z) / RES) + 1;

  function baseH(x, z) {
    const h = fbm(noiseA, x * 0.028, z * 0.028, 3) * 2.6 + fbm(noiseB, x * 0.09 + 3, z * 0.09 - 7, 2) * 0.4;
    const e = Math.max(Math.abs(x) - HW, Math.abs(z) - HH);
    const rim = smooth(-6, 24, e) * (6 + 3.5 * fbm(noiseC, x * 0.05, z * 0.05, 2));
    return h + rim;
  }
  function moundH(x, z, dR) {
    const m = fbm(noiseC, x * 0.06 + 20, z * 0.06 - 11, 2);
    return smooth(8, 19, dR) * Math.max(0, m + 0.12) * 4.2;
  }

  // Coarse distance field (2 unit cells) for far-away distance lookups.
  function coarseField(pts, cum) {
    const st = 2, cx = Math.ceil((mapW + 2 * PAD_X) / st) + 2, cz = Math.ceil((mapH + 2 * PAD_Z) / st) + 2;
    const d = new Float32Array(cx * cz).fill(1e9), s = new Float32Array(cx * cz);
    const sub = []; for (let i = 0; i < pts.length; i += 3) sub.push(i);
    for (let j = 0; j < cz; j++) for (let i = 0; i < cx; i++) {
      const x = X0 + i * st, z = Z0 + j * st;
      let best = 1e18, bi = 0;
      for (const k of sub) { const dx = pts[k].x - x, dz = pts[k].z - z, q = dx * dx + dz * dz; if (q < best) { best = q; bi = k; } }
      d[j * cx + i] = Math.sqrt(best); s[j * cx + i] = cum[bi];
    }
    return function (x, z) {
      const fx = clamp((x - X0) / st, 0, cx - 1.001), fz = clamp((z - Z0) / st, 0, cz - 1.001);
      const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * cx + i;
      const dd = lerp(lerp(d[k], d[k + 1], u), lerp(d[k + cx], d[k + cx + 1], u), v);
      return { d: dd, s: s[Math.round(fz) * cx + Math.round(fx)] };
    };
  }
  const roadCoarse = coarseField(road, roadCum);
  const riverCoarse = river ? coarseField(river, riverCum) : null;
  function roadInfo(x, z) {        // { d, s } distance to road centre and arc position
    const q = roadQuery(x, z, 9);
    if (q.i >= 0) return { d: q.d, s: q.s };
    const c = roadCoarse(x, z); return { d: Math.max(9, c.d), s: c.s };
  }
  function riverInfo(x, z) {
    if (!river) return { d: 1e9, s: 0 };
    const q = riverQuery(x, z, 12);
    if (q.i >= 0) return { d: q.d, s: q.s };
    const c = riverCoarse(x, z); return { d: Math.max(12, c.d), s: c.s };
  }

  // Road height profile: the ground under the road, smoothed a lot so the
  // road rolls gently up and down.
  const roadH = smoothArr(road.map(p => baseH(p.x, p.z)), 3, 12);
  const roadHAt = (s) => sampleArr(roadH, ROAD_STEP, s);
  const denH = roadH[roadH.length - 1];

  // River water level: smoothed ground along the river, always flowing downhill.
  let waterY = null;
  const RIVER_STEP = river ? riverCum[1] : 0.6;
  if (river) {
    const sm = smoothArr(river.map(p => baseH(p.x, p.z)), 3, 12);
    waterY = new Array(sm.length);
    if (sm[0] >= sm[sm.length - 1]) {
      waterY[0] = sm[0] - 1.7;
      for (let i = 1; i < sm.length; i++) waterY[i] = Math.min(waterY[i - 1] - 0.004, sm[i] - 1.7);
    } else {
      waterY[sm.length - 1] = sm[sm.length - 1] - 1.7;
      for (let i = sm.length - 2; i >= 0; i--) waterY[i] = Math.min(waterY[i + 1] - 0.004, sm[i] - 1.7);
    }
  }
  const waterAt = (s) => sampleArr(waterY, RIVER_STEP, s);

  // Fill the height grid.
  const NV = NX * NZ;
  const Hg = new Float32Array(NV);
  const dRoadG = new Float32Array(NV), sRoadG = new Float32Array(NV);
  const dRivG = new Float32Array(NV), sRivG = new Float32Array(NV);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i, x = X0 + i * RES, z = Z0 + j * RES;
    const ri = roadInfo(x, z), vi = riverInfo(x, z);
    dRoadG[k] = ri.d; sRoadG[k] = ri.s; dRivG[k] = vi.d; sRivG[k] = vi.s;
    let h = baseH(x, z) + moundH(x, z, ri.d);
    if (vi.d < RIVER_HW + 6.5) {
      const wy = waterAt(vi.s);
      let hc;
      if (vi.d < RIVER_HW + 0.6) hc = wy - 1.05 + 1.3 * smooth(0.2 * RIVER_HW, RIVER_HW + 0.6, vi.d);
      else hc = lerp(wy + 0.25, h, smooth(RIVER_HW + 0.6, RIVER_HW + 6.5, vi.d));
      h = Math.min(h, hc);
    }
    const w = (1 - smooth(ROAD_HW + 0.4, ROAD_HW + 4.8, ri.d)) * smooth(RIVER_HW + 1.0, RIVER_HW + 2.6, vi.d);
    if (w > 0) h = lerp(h, roadHAt(ri.s) - 0.02, w);
    const dd = Math.hypot(x - denCenter.x, z - denCenter.z);
    if (dd < 10.5) h = lerp(h, denH, 1 - smooth(7, 10.5, dd));
    Hg[k] = h;
  }

  // Exact height on the terrain triangles (matches the mesh perfectly).
  function heightAt(x, z) {
    const fx = clamp((x - X0) / RES, 0, NX - 1.0001), fz = clamp((z - Z0) / RES, 0, NZ - 1.0001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = Hg[j * NX + i], b = Hg[j * NX + i + 1], c = Hg[(j + 1) * NX + i], d = Hg[(j + 1) * NX + i + 1];
    if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  // Bilinear lookups of the stored distance grids (for scattering plants).
  function gridAt(arr, x, z) {
    const fx = clamp((x - X0) / RES, 0, NX - 1.0001), fz = clamp((z - Z0) / RES, 0, NZ - 1.0001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * NX + i;
    return lerp(lerp(arr[k], arr[k + 1], u), lerp(arr[k + NX], arr[k + NX + 1], u), v);
  }
  const dRoadAt = (x, z) => gridAt(dRoadG, x, z);
  const dRiverAt = (x, z) => gridAt(dRivG, x, z);
  function slopeAt(x, z, r) {
    r = r || 1;
    const h = [heightAt(x - r, z), heightAt(x + r, z), heightAt(x, z - r), heightAt(x, z + r), heightAt(x, z)];
    return (Math.max.apply(null, h) - Math.min.apply(null, h)) / r;
  }

  // Terrain mesh (indexed grid, smooth shading). Colours are filled in at the
  // end, once we know where the trees are (dark undergrowth under them).
  const terrainGeo = (function () {
    const pos = new Float32Array(NV * 3), uv = new Float32Array(NV * 2);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, x = X0 + i * RES, z = Z0 + j * RES;
      pos[k * 3] = x; pos[k * 3 + 1] = Hg[k]; pos[k * 3 + 2] = z;
      uv[k * 2] = x / 6; uv[k * 2 + 1] = z / 6;
    }
    const idx = new Uint32Array((NX - 1) * (NZ - 1) * 6);
    let o = 0;
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
      idx[o++] = a; idx[o++] = c; idx[o++] = b;
      idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  })();
