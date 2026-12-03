/* =====================================================================
   POM PATROL: JUNGLE DEFENSE  -  WORLD BUILDER  (parts/world.js)

   One function, buildWorld(THREE, scene, { seed, mapW, mapH }), builds the
   whole jungle map into the scene: hilly ground, a winding clay road, a
   river with plank bridges, trees, ferns, ruins, the dog den, lights, fog
   and little animated things (wind, water, fireflies).

   Plain script, no imports. It needs only THREE (r160). Every helper lives
   inside buildWorld so nothing leaks into the page.

   Returns:
     path            THREE.CatmullRomCurve3 the cats walk. Point y = road
                     surface height (bridges arch up), so put cats at
                     path.getPointAt(u) directly.
     pathLength      length of the path in world units
     heightAt(x,z)   ground height (put towers / effects at this y)
     isBuildable(x,z,radius) -> { ok, reason }
                     reason: '' | 'road' | 'water' | 'bounds' | 'den' |
                             'tree' | 'rock' | 'ruin' | 'steep'
     denPosition     Vector3, centre of the dog den (on the ground)
     spawnPosition   Vector3, first path point (just outside the map edge)
     bounds          { minX, maxX, minZ, maxZ } of the playable map
     update(dt, t)   call every frame: t = elapsed seconds
   ===================================================================== */
function buildWorld(THREE, scene, { seed, mapW = 120, mapH = 80 } = {}) {
  seed = (seed === undefined || seed === null || isNaN(seed)) ? 1 : (Math.floor(Number(seed)) >>> 0);
  const HW = mapW / 2, HH = mapH / 2;          // half sizes of the playable map
  const ROAD_HW = 2.6;                          // road half width
  const RIVER_HW = 3.3;                         // river half width (water edge)
  const PAD_X = 34, PAD_Z = 30;                 // terrain reaches this far beyond the map
  const RES = 0.8;                              // terrain grid spacing (world units)
  const V3 = THREE.Vector3;
  const t0 = (typeof performance !== 'undefined') ? performance.now() : 0;
  const buildMarks = {}; let markLast = t0, markLastName = 'head';
  const mark = (n) => { const t = (typeof performance !== 'undefined') ? performance.now() : 0; buildMarks[markLastName] = Math.round(t - markLast); markLast = t; markLastName = n; };

  /* ------------------------------------------------------------------
     SMALL MATHS HELPERS
     ------------------------------------------------------------------ */
  // Seeded random numbers: the same seed always gives the same map.
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // A separate random stream for each part of the map, so changing how
  // many ferns we place does not move the road.
  const stream = (k) => mulberry32((seed * 2654435761 + k * 40503 + 12345) >>> 0);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const TAU = Math.PI * 2;

  // 2D gradient noise (Perlin style) with a seeded permutation table.
  function makeNoise(rnd) {
    const perm = new Uint8Array(512);
    const p = []; for (let i = 0; i < 256; i++) p.push(i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const gx = [], gy = [];
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; gx.push(Math.cos(a)); gy.push(Math.sin(a)); }
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    return function (x, y) {
      const xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const X = xi & 255, Y = yi & 255;
      const g = (ix, iy, dx, dy) => { const h = perm[ix + perm[iy]] & 15; return gx[h] * dx + gy[h] * dy; };
      const n00 = g(X, Y, xf, yf), n10 = g(X + 1, Y, xf - 1, yf);
      const n01 = g(X, Y + 1, xf, yf - 1), n11 = g(X + 1, Y + 1, xf - 1, yf - 1);
      const u = fade(xf), v = fade(yf);
      return (lerp(lerp(n00, n10, u), lerp(n01, n11, u), v)) * 1.4;   // roughly -1..1
    };
  }
  const noiseA = makeNoise(stream(1));
  const noiseB = makeNoise(stream(2));
  const noiseC = makeNoise(stream(3));
  function fbm(n, x, y, oct) {
    let s = 0, a = 1, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) { s += n(x * f, y * f) * a; norm += a; a *= 0.5; f *= 2.03; }
    return s / norm;
  }

  // Colours. THREE.Color converts hex (sRGB) to linear for us.
  const C = (hex) => new THREE.Color(hex);
  const tmpC = new THREE.Color();
  function mixHex(a, b, t, out) { out = out || new THREE.Color(); return out.copy(a).lerp(b, clamp(t, 0, 1)); }

  /* ------------------------------------------------------------------
     GEOMETRY HELPERS
     All map geometry is built from these. Every geometry carries the same
     attributes (position, normal, uv, color, aWind) so any of them can be
     merged together. aWind = how much the wind shader moves that vertex.
     ------------------------------------------------------------------ */
  function makeGeo(pos, nor, uv, col, wind, idx) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv || new Array(pos.length / 3 * 2).fill(0), 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col || new Array(pos.length).fill(1), 3));
    g.setAttribute('aWind', new THREE.Float32BufferAttribute(wind || new Array(pos.length / 3).fill(0), 1));
    if (idx) g.setIndex(idx);
    if (!nor) g.computeVertexNormals();
    return g;
  }
  // Make sure a geometry (e.g. a THREE.BoxGeometry) has every attribute.
  function prep(g, color, wind, uvAt) {
    const n = g.attributes.position.count;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (uvAt) { const uv = g.attributes.uv; for (let i = 0; i < n; i++) uv.setXY(i, uvAt[0], uvAt[1]); }
    if (!g.attributes.color) {
      const c = new Float32Array(n * 3);
      const cc = color || C(0xffffff);
      for (let i = 0; i < n; i++) { c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    if (!g.attributes.aWind) g.setAttribute('aWind', new THREE.BufferAttribute(new Float32Array(n).fill(wind || 0), 1));
    return g;
  }
  // Merge many prepared geometries into one (keeps indices, so smooth normals stay smooth).
  function merge(list) {
    list = list.filter(Boolean);
    let nv = 0, ni = 0;
    for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const col = new Float32Array(nv * 3), wind = new Float32Array(nv);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let vo = 0, io = 0;
    for (const g of list) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array.subarray ? g.attributes.position.array.subarray(0, n * 3) : g.attributes.position.array, vo * 3);
      nor.set(g.attributes.normal.array, vo * 3);
      uv.set(g.attributes.uv.array, vo * 2);
      col.set(g.attributes.color.array, vo * 3);
      wind.set(g.attributes.aWind.array, vo);
      if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[io++] = a[i] + vo; }
      else { for (let i = 0; i < n; i++) idx[io++] = i + vo; }
      vo += n;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aWind', new THREE.BufferAttribute(wind, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  // Recolour a geometry vertex by vertex: fn(x,y,z,nx,ny,nz,i,out) fills out (THREE.Color).
  function paint(g, fn) {
    const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
    const out = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      fn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), i, out);
      c.setXYZ(i, out.r, out.g, out.b);
    }
    return g;
  }
  function setWind(g, fn) {
    const p = g.attributes.position, w = g.attributes.aWind;
    for (let i = 0; i < p.count; i++) w.setX(i, fn(p.getX(i), p.getY(i), p.getZ(i)));
    return g;
  }
  // Faceted (flat shaded) copy: used for stone.
  function facet(g) {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.computeVertexNormals();
    return ng;
  }
  // Nudge every vertex with noise (for rocks, stones, blobs).
  function jiggle(g, amount, freq, n) {
    n = n || noiseC;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setXYZ(i,
        x + n(x * freq + 11.3, z * freq + y * 0.7) * amount,
        y + n(y * freq + 5.1, x * freq + 2.9) * amount,
        z + n(z * freq + 7.7, y * freq + 1.3) * amount);
    }
    return g;
  }
  const M4 = () => new THREE.Matrix4();
  const Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new V3(), P = new V3();
  function trs(x, y, z, rx, ry, rz, sx, sy, sz) {
    E.set(rx || 0, ry || 0, rz || 0, 'YXZ'); Q.setFromEuler(E);
    P.set(x, y, z); S.set(sx === undefined ? 1 : sx, sy === undefined ? (sx === undefined ? 1 : sx) : sy, sz === undefined ? (sx === undefined ? 1 : sx) : sz);
    return M4().compose(P, Q, S);
  }
  function place(g, x, y, z, rx, ry, rz, sx, sy, sz) { g.applyMatrix4(trs(x, y, z, rx, ry, rz, sx, sy, sz)); return g; }

  /* Tube along a list of points (trunks, branches, roots, vines, ropes).
     radiusFn(t) gives the radius at 0..1 along the tube.
     opts: radial (sides), twist (turns), flute (bark ridges amount), fluteN,
           colorFn(t, angle, out), windFn(t), uvScale, capEnd, flatten (x/y ellipse) */
  function tube(points, radiusFn, opts) {
    opts = opts || {};
    const radial = opts.radial || 8;
    const n = points.length;
    const T = [], N = [], B = [];
    for (let i = 0; i < n; i++) {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
      T.push(new V3().subVectors(b, a).normalize());
    }
    // parallel transport frames
    let up = Math.abs(T[0].y) > 0.9 ? new V3(1, 0, 0) : new V3(0, 1, 0);
    N.push(new V3().crossVectors(T[0], up).normalize());
    B.push(new V3().crossVectors(T[0], N[0]).normalize());
    for (let i = 1; i < n; i++) {
      const axis = new V3().crossVectors(T[i - 1], T[i]);
      const nn = N[i - 1].clone();
      const len = axis.length();
      if (len > 1e-6) { axis.multiplyScalar(1 / len); const ang = Math.acos(clamp(T[i - 1].dot(T[i]), -1, 1)); nn.applyAxisAngle(axis, ang); }
      N.push(nn.normalize());
      B.push(new V3().crossVectors(T[i], nn).normalize());
    }
    const pos = [], nor = [], uv = [], col = [], wind = [], idx = [];
    const out = new THREE.Color(1, 1, 1);
    let sAcc = 0;
    const twist = opts.twist || 0, flute = opts.flute || 0, fluteN = opts.fluteN || 6;
    const fx = opts.flatten ? opts.flatten[0] : 1, fy = opts.flatten ? opts.flatten[1] : 1;
    const uvS = opts.uvScale || 1;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      if (i > 0) sAcc += points[i].distanceTo(points[i - 1]);
      const r = radiusFn(t);
      for (let j = 0; j <= radial; j++) {
        const a = j / radial * TAU;
        const fl = 1 + flute * Math.sin(a * fluteN + twist * TAU * t);
        const cx = Math.cos(a) * fx, cy = Math.sin(a) * fy;
        const nx = N[i].x * cx + B[i].x * cy, ny = N[i].y * cx + B[i].y * cy, nz = N[i].z * cx + B[i].z * cy;
        pos.push(points[i].x + nx * r * fl, points[i].y + ny * r * fl, points[i].z + nz * r * fl);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nor.push(nx / nl, ny / nl, nz / nl);
        uv.push(j / radial, sAcc * uvS);
        if (opts.colorFn) opts.colorFn(t, a, out, ny / nl); col.push(out.r, out.g, out.b);
        wind.push(opts.windFn ? opts.windFn(t) : 0);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    if (opts.capEnd) {
      const last = points[n - 1], ci = pos.length / 3;
      pos.push(last.x, last.y, last.z); nor.push(T[n - 1].x, T[n - 1].y, T[n - 1].z); uv.push(0.5, sAcc * uvS);
      if (opts.colorFn) opts.colorFn(1, 0, out, 1); col.push(out.r, out.g, out.b); wind.push(opts.windFn ? opts.windFn(1) : 0);
      const base = (n - 1) * (radial + 1);
      for (let j = 0; j < radial; j++) idx.push(base + j, ci, base + j + 1);
    }
    return makeGeo(pos, nor, uv, col, wind, idx);
  }
  // Smooth curve points through a few control points.
  function curvePts(ctrl, count) {
    const c = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
    return c.getPoints(count);
  }

  /* ------------------------------------------------------------------
     POLYLINE DISTANCE INDEX
     Fast "how far is (x,z) from the road / river centre line" queries.
     ------------------------------------------------------------------ */
  function PolyIndex(pts, cum, cell) {
    const minX = -HW - PAD_X - 10, minZ = -HH - PAD_Z - 10;
    const nx = Math.ceil((mapW + 2 * PAD_X + 20) / cell), nz = Math.ceil((mapH + 2 * PAD_Z + 20) / cell);
    const buckets = new Array(nx * nz);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const x0 = Math.floor((Math.min(a.x, b.x) - minX) / cell), x1 = Math.floor((Math.max(a.x, b.x) - minX) / cell);
      const z0 = Math.floor((Math.min(a.z, b.z) - minZ) / cell), z1 = Math.floor((Math.max(a.z, b.z) - minZ) / cell);
      for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
        if (xx < 0 || zz < 0 || xx >= nx || zz >= nz) continue;
        const k = zz * nx + xx; (buckets[k] || (buckets[k] = [])).push(i);
      }
    }
    const res = { d: 0, s: 0, i: 0, t: 0 };
    return function query(x, z, maxR) {
      res.d = Infinity; res.s = 0; res.i = -1;
      const r = Math.ceil(maxR / cell);
      const cx = Math.floor((x - minX) / cell), cz = Math.floor((z - minZ) / cell);
      let best = maxR * maxR;
      for (let zz = cz - r; zz <= cz + r; zz++) {
        if (zz < 0 || zz >= nz) continue;
        for (let xx = cx - r; xx <= cx + r; xx++) {
          if (xx < 0 || xx >= nx) continue;
          const bk = buckets[zz * nx + xx]; if (!bk) continue;
          for (let q = 0; q < bk.length; q++) {
            const i = bk[q], a = pts[i], b = pts[i + 1];
            const ex = b.x - a.x, ez = b.z - a.z;
            const L2 = ex * ex + ez * ez || 1e-9;
            let t = ((x - a.x) * ex + (z - a.z) * ez) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
            const dx = a.x + ex * t - x, dz = a.z + ez * t - z;
            const d2 = dx * dx + dz * dz;
            if (d2 < best) { best = d2; res.i = i; res.t = t; }
          }
        }
      }
      if (res.i >= 0) { res.d = Math.sqrt(best); res.s = cum[res.i] + (cum[res.i + 1] - cum[res.i]) * res.t; }
      return res;
    };
  }
  function cumLen(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)); return c; }
  // value of an array sampled every `step` units of arc length, linear interpolation
  function sampleArr(arr, step, s) { const f = clamp(s / step, 0, arr.length - 1); const i = Math.min(arr.length - 2, Math.floor(f)); return lerp(arr[i], arr[i + 1], f - i); }
  function smoothArr(arr, passes, rad) {
    let a = arr.slice();
    for (let p = 0; p < passes; p++) {
      const b = new Array(a.length);
      for (let i = 0; i < a.length; i++) { let s = 0, n = 0; for (let k = -rad; k <= rad; k++) { const j = clamp(i + k, 0, a.length - 1); s += a[j]; n++; } b[i] = s / n; }
      a = b;
    }
    return a;
  }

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

  mark('materials');

  /* =====================================================================
     MATERIALS
     Lambert everywhere (cheap, soft, stylised). Foliage shares one material
     with a wind shader: each vertex sways by its aWind weight, with a phase
     taken from the instance position so neighbouring plants do not move in
     lock-step.
     ===================================================================== */
  const timeU = { value: 0 };
  function addWind(mat, strength) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = timeU;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aWind;')
        .replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          'vec3 wOrigin = vec3(0.0);',
          '#ifdef USE_INSTANCING',
          '  wOrigin = instanceMatrix[3].xyz;',
          '#endif',
          'float wPh = dot(wOrigin.xz, vec2(0.21, 0.17));',
          'float wGust = 0.65 + 0.35 * sin(uTime * 0.35 + wOrigin.x * 0.02);',
          'float wSway = (sin(uTime * 1.25 + wPh) * 0.7 + sin(uTime * 2.3 + wPh * 1.7) * 0.3) * wGust;',
          'float wFl = sin(uTime * 7.0 + position.x * 2.7 + position.z * 2.1 + position.y * 1.3 + wPh * 3.0);',
          'transformed.x += aWind * (wSway * ' + (0.16 * strength).toFixed(3) + ' + wFl * 0.018);',
          'transformed.z += aWind * (wSway * ' + (0.10 * strength).toFixed(3) + ' + cos(uTime * 6.1 + position.y * 2.0 + wPh) * 0.018);',
          'transformed.y += aWind * wFl * 0.012;'
        ].join('\n'));
      // leaves are thin: light both sides the same (no dark backs)
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif');
    };
    mat.customProgramCacheKey = () => 'pomWind' + strength;
    return mat;
  }
  const matFoliage = addWind(new THREE.MeshLambertMaterial({ map: foliageTex, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide }), 1);
  const matBark = new THREE.MeshLambertMaterial({ map: barkTex, vertexColors: true });
  const matWood = new THREE.MeshLambertMaterial({ map: woodTex, vertexColors: true });
  const matStone = new THREE.MeshLambertMaterial({ map: stoneTex, vertexColors: true, flatShading: true });
  const matPlain = new THREE.MeshLambertMaterial({ vertexColors: true });          // ropes, bones, misc
  const matGlow = new THREE.MeshBasicMaterial({ vertexColors: true });             // glowing things (unlit)
  const matTerrain = new THREE.MeshLambertMaterial({ map: groundTex, vertexColors: true });
  const matRoad = new THREE.MeshLambertMaterial({ map: roadTex, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const matPuddle = new THREE.MeshPhongMaterial({ color: 0x2e3326, specular: 0x8c8466, shininess: 90, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

  // Everything we add goes into one group so the game can find it.
  const root = new THREE.Group();
  root.name = 'world';
  scene.add(root);
  function addMesh(geo, mat, cast, receive, name) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = !!cast; m.receiveShadow = receive !== false;
    if (name) m.name = name;
    root.add(m);
    return m;
  }

  /* Instancing: plants and props are collected as (template, matrix, tint)
     and turned into one InstancedMesh per template part at the end. */
  const instBuckets = new Map();
  function addInstance(key, parts, matrix, tints) {
    let b = instBuckets.get(key);
    if (!b) { b = { parts, mats: [], tints: [] }; instBuckets.set(key, b); }
    b.mats.push(matrix);
    b.tints.push(tints);
  }
  const instStats = {};
  function flushInstances() {
    for (const [key, b] of instBuckets) {
      instStats[key] = { n: b.mats.length, tris: b.parts.reduce((a, p) => a + (p.geo.index ? p.geo.index.count : p.geo.attributes.position.count) / 3, 0) };
      b.parts.forEach((part, pi) => {
        const im = new THREE.InstancedMesh(part.geo, part.mat, b.mats.length);
        for (let i = 0; i < b.mats.length; i++) {
          im.setMatrixAt(i, b.mats[i]);
          const t = b.tints[i] && b.tints[i][pi];
          im.setColorAt(i, t || C(0xffffff));
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.castShadow = !!part.cast; im.receiveShadow = part.receive !== false;
        im.computeBoundingSphere();
        im.name = key + ':' + pi;
        root.add(im);
      });
    }
  }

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

  mark('water');

  /* =====================================================================
     BRIDGES: hand-built plank bridges where the road crosses the river.
     Individual planks (each slightly crooked), two log stringers, posts
     driven into the river bed, cross beams, sagging rope rails with lashings.
     The deck arches up a little in the middle.
     ===================================================================== */
  const brng = stream(10);
  const BR = (a, b) => a + (b - a) * brng();
  // smooth (interpolated) position / direction on the road centre line at arc length s
  function roadPt(s) {
    const f = clamp(s / ROAD_STEP, 0, road.length - 1.001), i = Math.floor(f), t = f - i;
    return road[i].clone().lerp(road[i + 1], t);
  }
  function roadDr(s) {
    const f = clamp(s / ROAD_STEP, 0, road.length - 1.001), i = Math.floor(f), t = f - i;
    return roadDir[i].clone().lerp(roadDir[i + 1], t).normalize();
  }
  const waterFoamSpots = [];        // { x, z, r } foam rings in the water
  const lanternSpots = [];          // good places to hang a lantern
  for (const b of bridges) {
    const pa = roadPt(b.s0), pb = roadPt(b.s1);
    b.yA = heightAt(pa.x, pa.z) + 0.05; b.yB = heightAt(pb.x, pb.z) + 0.05;
    const span = b.s1 - b.s0;
    b.arch = 0.35 + span * 0.03;
    b.deck = (s) => { const u = clamp((s - b.s0) / span, 0, 1); return lerp(b.yA, b.yB, u) + b.arch * Math.sin(Math.PI * u); };
  }
  const bridgeTop = (b, s) => b.deck(s) + 0.1;
  (function buildBridges() {
    if (!bridges.length) return;
    const planks = [], logs = [], ropes = [];
    for (const b of bridges) {
      const span = b.s1 - b.s0;
      // planks
      for (let s = b.s0 + 0.16; s < b.s1 - 0.1; s += 0.34) {
        const p = roadPt(s), d = roadDr(s);
        const slope = (b.deck(s + 0.2) - b.deck(s - 0.2)) / 0.4;
        const L = ROAD_HW * 2 * 0.96 + BR(-0.18, 0.18);
        const g = new THREE.BoxGeometry(L, 0.1, 0.3);
        const lat = BR(-0.08, 0.08);
        g.applyMatrix4(trs(p.x - d.z * lat, b.deck(s) + 0.05 + BR(-0.015, 0.015), p.z + d.x * lat, -Math.atan(slope) + BR(-0.02, 0.02), Math.atan2(d.x, d.z) + BR(-0.05, 0.05), BR(-0.02, 0.02)));
        const tone = brng();
        const c = tone < 0.15 ? C(0x7c7466) : tone < 0.3 ? C(0x6d5a3e) : C(0x8e6c48);
        c.multiplyScalar(BR(0.85, 1.1));
        prep(g, c);
        planks.push(g);
      }
      // stringers under the planks
      for (const side of [-1, 1]) {
        const pts = [];
        for (let s = b.s0 - 0.3; s <= b.s1 + 0.3; s += 0.8) { const p = roadPt(s), d = roadDr(s), o = side * ROAD_HW * 0.62; pts.push(new V3(p.x - d.z * o, b.deck(s) - 0.12, p.z + d.x * o)); }
        logs.push(tube(pts, () => 0.13, { radial: 6, uvScale: 0.4, colorFn: barkColor(C(0x6a5440), C(0x3e3022), 0, 0) }));
      }
      // posts
      const nPost = span > 13 ? 4 : 3;
      const posts = { '-1': [], '1': [] };
      for (let q = 0; q < nPost; q++) {
        const s = lerp(b.s0 + 0.3, b.s1 - 0.3, q / (nPost - 1));
        const p = roadPt(s), d = roadDr(s);
        const ends = [];
        for (const side of [-1, 1]) {
          const o = side * (ROAD_HW * 0.98 + 0.12);
          const x = p.x - d.z * o, z = p.z + d.x * o;
          const yb = heightAt(x, z) - 0.5, yt = b.deck(s) + 1.05 + BR(-0.06, 0.1);
          const lean = new V3(BR(-0.06, 0.06), 0, BR(-0.06, 0.06));
          const pts = [new V3(x, yb, z), new V3(x + lean.x * 0.5, (yb + yt) / 2, z + lean.z * 0.5), new V3(x + lean.x, yt, z + lean.z)];
          logs.push(tube(pts, (t) => 0.13 - t * 0.02, { radial: 7, uvScale: 0.5, capEnd: true, colorFn: barkColor(C(0x6e5a44), C(0x3e3022), 0.5, 0.25) }));
          posts[side].push(new V3(x + lean.x, yt, z + lean.z));
          ends.push(new V3(x, b.deck(s) - 0.22, z));
          if (heightAt(x, z) < (river ? waterAt(riverQuery(x, z, 15).s) : -99)) waterFoamSpots.push({ x, z, r: 0.35 });
          if (q === 0 || q === nPost - 1) lanternSpots.push({ x: x + lean.x, y: yt, z: z + lean.z, dx: -d.z * side, dz: d.x * side, bridge: true });
        }
        logs.push(tube([ends[0], ends[1]], () => 0.1, { radial: 6, colorFn: barkColor(C(0x6a5440), C(0x3e3022), 0, 0) }));
      }
      // rope rails with a sag, plus lashings round the posts
      for (const side of [-1, 1]) {
        const ps = posts[side];
        for (let q = 0; q < ps.length - 1; q++) {
          for (const [drop, sag] of [[0.1, 0.2], [0.55, 0.12]]) {
            const a = ps[q].clone().add(new V3(0, -drop, 0)), c = ps[q + 1].clone().add(new V3(0, -drop, 0));
            const pts = [];
            for (let k = 0; k <= 12; k++) { const t = k / 12; const p = a.clone().lerp(c, t); p.y -= Math.sin(Math.PI * t) * sag; pts.push(p); }
            ropes.push(tube(pts, () => 0.032, { radial: 4, colorFn: (t, an, out) => out.copy(COL.rope).multiplyScalar(0.9 + 0.1 * Math.sin(an * 3 + t * 40)) }));
          }
        }
        for (const p of ps) for (const drop of [0.1, 0.55]) {
          const g = new THREE.TorusGeometry(0.15, 0.04, 4, 9); g.rotateX(Math.PI / 2); g.translate(p.x, p.y - drop, p.z); prep(g, C(0x8a7452)); ropes.push(g);
        }
      }
      // stones piled at the four corners of the bridge
      for (const s of [b.s0 - 0.2, b.s1 + 0.2]) for (const side of [-1, 1]) {
        const p = roadPt(s), d = roadDr(s), o = side * (ROAD_HW + 0.7);
        for (let k = 0; k < 2; k++) {
          const x = p.x - d.z * o + BR(-0.5, 0.5), z = p.z + d.x * o + BR(-0.5, 0.5), sc = BR(0.35, 0.6);
          const kk = Math.floor(brng() * 4);
          addInstance('rock' + kk, rockParts[kk], trs(x, heightAt(x, z) - sc * 0.2, z, BR(-0.2, 0.2), BR(0, TAU), 0, sc), [C(0xffffff)]);
        }
      }
    }
    addMesh(merge(planks), matWood, true, true, 'bridgePlanks');
    addMesh(merge(logs), matBark, true, true, 'bridgeLogs');
    addMesh(merge(ropes), matPlain, true, true, 'bridgeRopes');
  })();

  /* =====================================================================
     RIVER WATER: a ribbon at the water level (the banks hide its edges).
     Custom shader: deep/shallow colour by depth, drifting flow streaks,
     foam along the shore and around rocks and posts, sun glints.
     ===================================================================== */
  let waterMat = null;
  if (river) {
    const wrng = stream(11);
    const WR = (a, b) => a + (b - a) * wrng();
    // rocks poking out of the water
    for (let k = 0; k < 40 && waterFoamSpots.length < 26; k++) {
      const i = Math.floor(WR(0.05, 0.95) * river.length);
      const p = river[i];
      if (!inMap(p.x, p.z, -6)) continue;
      if (bridges.some(b => { const q = roadPt((b.s0 + b.s1) / 2); return Math.hypot(q.x - p.x, q.z - p.z) < 7; })) continue;
      const a = river[Math.max(0, i - 1)], c = river[Math.min(river.length - 1, i + 1)];
      const dx = c.x - a.x, dz = c.z - a.z, dl = Math.hypot(dx, dz) || 1;
      const lat = WR(-0.85, 0.85) * RIVER_HW;
      const x = p.x - dz / dl * lat, z = p.z + dx / dl * lat;
      const sc = WR(0.5, 1.1), wy = waterY[i];
      const kk = Math.floor(wrng() * 2);
      addInstance('rock' + kk, rockParts[kk], trs(x, wy + WR(0.1, 0.3) - sc * 0.3, z, WR(-0.3, 0.3), WR(0, TAU), WR(-0.3, 0.3), sc, sc * WR(0.7, 1.0), sc), [C(0xffffff).multiplyScalar(0.8)]);
      waterFoamSpots.push({ x, z, r: sc * 0.8 });
    }
    const ACR = 12, half = RIVER_HW + 2.2;
    const pos = [], uv = [], dep = [], foam = [], idx = [];
    for (let i = 0; i < river.length; i++) {
      const p = river[i];
      const a = river[Math.max(0, i - 1)], c = river[Math.min(river.length - 1, i + 1)];
      const dx = c.x - a.x, dz = c.z - a.z, dl = Math.hypot(dx, dz) || 1;
      const wy = waterY[i];
      for (let k = 0; k <= ACR; k++) {
        const f = -1 + 2 * k / ACR;
        const x = p.x - dz / dl * f * half, z = p.z + dx / dl * f * half;
        pos.push(x, wy, z);
        uv.push(k / ACR, riverCum[i]);
        dep.push(wy - heightAt(x, z));
        let fo = 0;
        for (const sp of waterFoamSpots) { const dd = Math.hypot(x - sp.x, z - sp.z); if (dd < sp.r * 1.9) fo = Math.max(fo, 0.85 * (1 - smooth(sp.r * 0.7, sp.r * 1.9, dd))); }
        foam.push(fo);
      }
      if (i < river.length - 1) for (let k = 0; k < ACR; k++) { const a0 = i * (ACR + 1) + k, b0 = a0 + ACR + 1; idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
    g.setAttribute('aFoam', new THREE.Float32BufferAttribute(foam, 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    // flow direction: water runs downhill (waterY decreases with uv.y or the other way)
    const flowSign = waterY[0] >= waterY[waterY.length - 1] ? 1 : -1;
    waterMat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uTime: { value: 0 },
        uDeep: { value: C(0x173a36) }, uShallow: { value: C(0x355e4e) }, uFoam: { value: C(0xb9c8ae) },
        uGlint: { value: C(0xffd9a0) }, uFlow: { value: flowSign }, uSky: { value: C(0x6d8677) },
        uSunDir: { value: new V3(-0.55, 0.46, -0.7).normalize() }
      }]),
      vertexShader: [
        'attribute float aDepth; attribute float aFoam;',
        'varying vec2 vUv; varying float vDepth; varying float vFoam; varying vec3 vW;',
        'uniform float uTime;',
        '#include <fog_pars_vertex>',
        'void main(){',
        '  vUv = uv; vDepth = aDepth; vFoam = aFoam;',
        '  vec3 p = position;',
        '  p.y += sin(uv.y * 0.9 - uTime * 1.7) * 0.025 + sin(uv.x * 9.0 + uv.y * 0.5 + uTime * 1.2) * 0.015;',
        '  vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz;',
        '  vec4 mvPosition = viewMatrix * wp;',
        '  gl_Position = projectionMatrix * mvPosition;',
        '  #include <fog_vertex>',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform vec3 uGlint; uniform float uFlow; uniform vec3 uSky; uniform vec3 uSunDir;',
        'varying vec2 vUv; varying float vDepth; varying float vFoam; varying vec3 vW;',
        '#include <fog_pars_fragment>',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);',
        '  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }',
        'void main(){',
        '  float depth = clamp(vDepth, 0.0, 1.4);',
        '  vec3 c = mix(uShallow, uDeep, smoothstep(0.05, 1.0, depth));',
        '  float t = uTime * uFlow;',
        '  float n1 = vnoise(vec2(vUv.x * 5.0, vUv.y * 0.55 - t * 0.7));',
        '  float n2 = vnoise(vec2(vUv.x * 11.0 + 3.0, vUv.y * 1.3 - t * 1.1));',
        '  float streak = smoothstep(0.62, 0.82, n1 * 0.55 + n2 * 0.45);',
        '  c += streak * vec3(0.05, 0.075, 0.06);',
        '  vec3 V = normalize(cameraPosition - vW);',
        '  vec3 N = normalize(vec3((n1 - 0.5) * 0.25 + (n2 - 0.5) * 0.15, 1.0, (n2 - 0.5) * 0.25));',
        '  float fres = pow(1.0 - max(dot(V, N), 0.0), 3.0);',
        '  c = mix(c, uSky, clamp(fres * 0.85, 0.0, 0.7));',
        '  float n3 = vnoise(vW.xz * 3.1 + vec2(t * 0.9, -t * 0.6));',
        '  vec3 Ns = normalize(vec3((n3 - 0.5) * 0.7, 1.0, (n2 - 0.5) * 0.7));',
        '  float spec = pow(max(dot(reflect(-uSunDir, Ns), V), 0.0), 220.0);',
        '  c += uGlint * spec * 0.45;',
        '  float shore = 1.0 - smoothstep(0.0, 0.2, vDepth);',
        '  float f = max(shore, vFoam);',
        '  float fn = vnoise(vW.xz * 2.2 + vec2(t * 0.4, -t * 0.5)) * 0.6 + vnoise(vW.xz * 5.0 - vec2(t * 0.8, t * 0.3)) * 0.4;',
        '  float foam = smoothstep(0.55, 0.72, f * 0.75 + fn * 0.55 - 0.22);',
        '  c = mix(c, uFoam, foam * 0.7);',
        '  float g = pow(max(0.0, n2 * n1 * 1.7 - 0.55), 2.0) * 1.2;',
        '  c += uGlint * g * 0.35;',
        '  gl_FragColor = vec4(c, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '  #include <fog_fragment>',
        '}'
      ].join('\n')
    });
    const wm = new THREE.Mesh(g, waterMat);
    wm.name = 'water';
    wm.receiveShadow = false;
    root.add(wm);
  }

  mark('den');

  /* =====================================================================
     THE DOG DEN (end of the road)
     A hand-built plank kennel-fort on stilts: plank walls with battens,
     sharpened corner logs, a shingled gable roof with moss, an arched door,
     a bone sign nailed to the gable, a picket fence round the front yard,
     and a lantern by the door. Built in local space (front = +z) and then
     turned to face the incoming road.
     ===================================================================== */
  const drng = stream(12);
  const DR = (a, b) => a + (b - a) * drng();
  const lights = [];   // point lights we create (max 6 in total)
  const glowSpots = []; // { x, y, z, size, color } soft halo sprites
  const denFwd = roadDir[roadDir.length - 1].clone().negate();
  const denYaw = Math.atan2(denFwd.x, denFwd.z);
  const denMatrix = trs(denCenter.x, denH, denCenter.z, 0, denYaw, 0);
  const denToWorld = (x, y, z) => new V3(x, y, z).applyMatrix4(denMatrix);
  (function buildDen() {
    const wood = [], logs = [], roof = [], plain = [], glow = [];
    const box = (list, w, h, d, x, y, z, rx, ry, rz, col) => { const g = new THREE.BoxGeometry(w, h, d); g.applyMatrix4(trs(x, y, z, rx || 0, ry || 0, rz || 0)); prep(g, col); list.push(g); return g; };
    const woodCol = () => { const r = drng(); return (r < 0.2 ? C(0x8a6440) : r < 0.4 ? C(0x9c7650) : r < 0.55 ? C(0x7a6a58) : C(0xa4805a)).multiplyScalar(DR(0.85, 1.08)); };
    const W2 = 2.1, D2 = 1.8, floorY = 0.42, wallH = 2.0, wallTop = floorY + wallH, peak = wallTop + 1.45;
    // floor deck on stilts
    for (let z = -D2 - 0.25; z <= D2 + 0.7; z += 0.36) box(wood, 2 * W2 + 0.5 + DR(-0.1, 0.1), 0.1, 0.33, DR(-0.05, 0.05), floorY - 0.05, z, 0, DR(-0.02, 0.02), 0, woodCol());
    for (const x of [-W2, 0, W2]) for (const z of [-D2, D2 + 0.4]) logs.push(tube([new V3(x, -0.5, z), new V3(x, floorY - 0.1, z)], () => 0.14, { radial: 7, capEnd: true, colorFn: barkColor(COL.bark, COL.barkDark, 0.4, 1) }));
    // walls: individual vertical planks
    const gable = (x) => (peak - wallTop - 0.1) * Math.max(0, 1 - Math.abs(x) / (W2 + 0.05));
    for (let x = -W2 + 0.17; x < W2 - 0.1; x += 0.34) {
      const hb = wallH + gable(x) + DR(-0.06, 0.04);
      box(wood, 0.31, hb, 0.09, x, floorY + hb / 2, -D2, DR(-0.015, 0.015), 0, 0, woodCol());
      // front wall, leaving an arched door
      const dw = 0.75;
      if (Math.abs(x) < dw) {
        const low = floorY + 1.35 + Math.sqrt(Math.max(0, dw * dw - x * x)) * 0.5;
        const top = floorY + hb;
        box(wood, 0.31, top - low, 0.09, x, (low + top) / 2, D2, 0, 0, 0, woodCol());
      } else box(wood, 0.31, hb, 0.09, x, floorY + hb / 2, D2, DR(-0.015, 0.015), 0, 0, woodCol());
    }
    for (let z = -D2 + 0.17; z < D2 - 0.1; z += 0.34) for (const sx of [-1, 1]) {
      const hb = wallH + DR(-0.05, 0.05);
      box(wood, 0.09, hb, 0.31, sx * W2, floorY + hb / 2, z, 0, 0, DR(-0.015, 0.015), woodCol());
    }
    // battens across the planks
    for (const y of [floorY + 0.45, floorY + 1.75]) {
      box(wood, 2 * W2 - 0.1, 0.16, 0.06, 0, y, -D2 - 0.08, 0, 0, DR(-0.03, 0.03), woodCol().multiplyScalar(0.85));
      for (const sx of [-1, 1]) box(wood, 0.06, 0.16, 2 * D2 - 0.1, sx * (W2 + 0.08), y, 0, DR(-0.03, 0.03), 0, 0, woodCol().multiplyScalar(0.85));
      if (y < floorY + 1) for (const sx of [-1, 1]) box(wood, W2 - 0.85, 0.16, 0.06, sx * (W2 + 0.85) / 2, y, D2 + 0.08, 0, 0, 0, woodCol().multiplyScalar(0.85));
    }
    // sharpened corner logs (fort look)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (W2 + 0.12), z = sz * (D2 + 0.12), h = wallTop - 0.3 - DR(0, 0.1);
      logs.push(tube([new V3(x, -0.4, z), new V3(x, h, z)], () => 0.17, { radial: 7, colorFn: barkColor(COL.bark, COL.barkDark, 0.4, 0.3) }));
      const tip = new THREE.ConeGeometry(0.17, 0.38, 7); tip.translate(x, h + 0.19, z); prep(tip, C(0x9a7a56)); logs.push(tip);
    }
    // door frame (log arch) and dark inside
    {
      const pts = [];
      for (let k = 0; k <= 14; k++) { const a = Math.PI * k / 14; pts.push(new V3(Math.cos(a) * 0.82, floorY + 1.35 + Math.sin(a) * 0.42, D2 + 0.07)); }
      logs.push(tube(pts, () => 0.08, { radial: 6, colorFn: barkColor(COL.barkLight, COL.bark, 0, 0) }));
      for (const sx of [-1, 1]) logs.push(tube([new V3(sx * 0.82, floorY, D2 + 0.07), new V3(sx * 0.82, floorY + 1.37, D2 + 0.07)], () => 0.08, { radial: 6, colorFn: barkColor(COL.barkLight, COL.bark, 0, 0) }));
      box(plain, 2 * W2 - 0.15, wallH, 2 * D2 - 0.15, 0, floorY + wallH / 2, 0, 0, 0, 0, C(0x160f0a));
      box(plain, 1.3, 0.04, 0.8, 0, floorY + 0.03, D2 - 0.35, 0, 0, 0, C(0x8a6a3a));   // straw mat in the doorway
    }
    // roof: ridge runs front to back (door in the gable, classic kennel);
    // rows of overlapping shingle boards, with moss creeping over some of them
    {
      const run = W2 + 0.6, rise = peak - (wallTop - 0.2), L = Math.hypot(run, rise), ang = Math.atan2(rise, run);
      for (const sx of [-1, 1]) {
        const rows = Math.ceil(L / 0.4);
        for (let r = 0; r < rows; r++) {
          const ds = (r + 0.5) / rows * L;
          let z = -D2 - 0.6 + (r % 2 ? 0.25 : 0);
          while (z < D2 + 0.6) {
            const len = Math.min(DR(0.55, 0.95), D2 + 0.65 - z);
            const cz = z + len / 2;
            const x = sx * ds * Math.cos(ang), y = peak + 0.08 - ds * Math.sin(ang) + 0.03 * (r % 2);
            const mossy = clamp(noiseA(cz * 0.5 + sx * 7, ds * 0.7) * 1.4 + (r > rows - 3 ? 0.3 : 0), 0, 1);
            const col = (drng() < 0.18 ? C(0x7d6a58) : C(0x7a4026).lerp(C(0x9a5832), drng())).multiplyScalar(DR(0.82, 1.05));
            col.lerp(C(0x4f6428), mossy * 0.75);
            box(roof, 0.48, 0.06, len - 0.04, x, y, cz, DR(-0.03, 0.03), DR(-0.03, 0.03), -sx * (ang + 0.07) + DR(-0.02, 0.02), col);
            z += len;
          }
        }
      }
      logs.push(tube([new V3(0, peak + 0.14, -D2 - 0.75), new V3(0, peak + 0.14, D2 + 0.75)], () => 0.15, { radial: 7, capEnd: true, colorFn: barkColor(COL.bark, COL.barkDark, 0, 0) }));
      // barge boards along the gable edges, front and back
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(wood, L + 0.2, 0.22, 0.08, sx * run / 2, peak - rise / 2 + 0.03, sz * (D2 + 0.62), 0, 0, -sx * ang, woodCol().multiplyScalar(0.8));
    }
    // bone sign on the front gable
    {
      const y = wallTop + 0.5, z = D2 + 0.12;
      box(wood, 1.75, 0.6, 0.06, 0, y, z, 0, 0, 0.04, C(0x5a3f28));
      const bone = [];
      const shaft = new THREE.CylinderGeometry(0.085, 0.085, 1.1, 10); shaft.rotateZ(Math.PI / 2); prep(shaft); bone.push(shaft);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const k = new THREE.SphereGeometry(0.15, 12, 8); k.translate(sx * 0.58, sy * 0.1, 0); prep(k); bone.push(k); }
      const bg = merge(bone); bg.applyMatrix4(trs(0, y, z + 0.1, 0, 0, 0.07));
      paint(bg, (x2, y2, z2, nx, ny, nz, i, out) => out.copy(C(0xf1e4c2)).lerp(C(0xc9b48a), clamp(-ny * 0.5 + 0.2, 0, 1)));
      plain.push(bg);
      for (const sx of [-0.25, 0.25]) { const n = new THREE.SphereGeometry(0.035, 6, 4); n.translate(sx, y + 0.02, z + 0.21); prep(n, C(0x2a2622)); plain.push(n); }
    }
    // picket fence around the front yard, open where the road comes in
    {
      const Rf = 5.6;
      const posts = [];
      for (const sideSign of [-1, 1]) {
        for (let a = 0.62; a <= 1.95; a += 1.0 / Rf) posts.push({ a: sideSign * a });
      }
      posts.sort((p, q) => p.a - q.a);
      for (const p of posts) {
        const x = Math.sin(p.a) * Rf, z = Math.cos(p.a) * Rf + 0.6;
        const gate = Math.abs(Math.abs(p.a) - 0.62) < 0.01;
        const h = gate ? 1.55 : DR(0.95, 1.1);
        logs.push(tube([new V3(x, -0.3, z), new V3(x + DR(-0.04, 0.04), h, z + DR(-0.04, 0.04))], () => gate ? 0.12 : 0.08, { radial: 6, capEnd: true, colorFn: barkColor(COL.barkLight, COL.bark, 0.3, 0.4) }));
        p.x = x; p.z = z; p.h = h;
        if (gate) { const tip = new THREE.ConeGeometry(0.12, 0.3, 7); tip.translate(x, h + 0.15, z); prep(tip, C(0x9a7a56)); logs.push(tip); }
      }
      for (let i = 0; i < posts.length - 1; i++) {
        const a = posts[i], b = posts[i + 1];
        if (Math.sign(a.a) !== Math.sign(b.a)) continue;           // the gate gap
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, len = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z);
        for (const y of [0.32, 0.72]) box(wood, 0.05, 0.09, len + 0.1, mx, y + DR(-0.03, 0.03), mz, 0, yaw, DR(-0.04, 0.04), woodCol().multiplyScalar(0.9));
        for (let k = 1; k <= 3; k++) {
          if (drng() < 0.1) continue;                                // a missing picket
          const t = k / 4, px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t), ph = DR(0.78, 0.9), tl = DR(-0.08, 0.08);
          const pc = woodCol();
          box(wood, 0.13, ph, 0.05, px, ph / 2 - 0.05, pz, 0, yaw + Math.PI / 2, tl, pc);
          const tip = new THREE.ConeGeometry(0.095, 0.17, 4); tip.rotateY(Math.PI / 4); tip.scale(1, 1, 0.4); tip.applyMatrix4(trs(px + Math.sin(tl) * -ph * 0.5, ph - 0.05 + 0.07, pz, 0, yaw + Math.PI / 2, tl)); prep(tip, pc); wood.push(tip);
        }
      }
    }
    // yard props: food bowl, firewood, crate, a chewed ball
    {
      const bowlPts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.3, 0), new THREE.Vector2(0.36, 0.14), new THREE.Vector2(0.3, 0.15), new THREE.Vector2(0.27, 0.05), new THREE.Vector2(0, 0.05)];
      const bowl = new THREE.LatheGeometry(bowlPts, 14); bowl.translate(1.5, floorY, D2 + 0.45); prep(bowl, C(0xb8483a)); plain.push(bowl);
      for (let k = 0; k < 7; k++) {
        const row = k < 4 ? 0 : 1, i = row ? k - 4 : k;
        const z = -0.6 + i * 0.3 + row * 0.15, y = 0.15 + row * 0.26;
        logs.push(tube([new V3(-W2 - 0.55, y, z), new V3(-W2 - 1.65, y, z + DR(-0.05, 0.05))], () => 0.13, { radial: 7, capEnd: true, colorFn: barkColor(COL.barkLight, COL.bark, 0, 0) }));
      }
      box(wood, 0.7, 0.55, 0.7, W2 + 0.95, 0.27, 1.2, 0, 0.3, 0, C(0x8e6a44));
      box(wood, 0.74, 0.08, 0.74, W2 + 0.95, 0.55, 1.2, 0, 0.3, 0, C(0x7a5a3a));
      const ball = new THREE.IcosahedronGeometry(0.17, 2); ball.translate(-1.2, 0.17, D2 + 2.2); prep(ball, C(0xd9a23a)); plain.push(ball);
    }
    // lantern by the door
    {
      const lx = 1.05, ly = floorY + 1.75, lz = D2 + 0.32;
      box(wood, 0.06, 0.06, 0.4, lx, ly + 0.36, D2 + 0.18, 0, 0, 0, C(0x4a3424));
      const frame = new THREE.CylinderGeometry(0.15, 0.17, 0.05, 6); frame.translate(lx, ly + 0.2, lz); prep(frame, C(0x2c2520)); plain.push(frame);
      const base = new THREE.CylinderGeometry(0.15, 0.13, 0.05, 6); base.translate(lx, ly - 0.2, lz); prep(base, C(0x2c2520)); plain.push(base);
      const lid = new THREE.ConeGeometry(0.17, 0.16, 6); lid.translate(lx, ly + 0.3, lz); prep(lid, C(0x2c2520)); plain.push(lid);
      const gl = new THREE.CylinderGeometry(0.12, 0.12, 0.36, 6); gl.translate(lx, ly, lz); prep(gl, C(0xffc46a)); glow.push(gl);
      const wp = denToWorld(lx, ly, lz + 0.15);
      lights.push({ x: wp.x, y: wp.y, z: wp.z, color: 0xffb35c, intensity: 7, dist: 11, flicker: true });
      glowSpots.push({ x: wp.x, y: wp.y, z: wp.z, size: 3.2, color: C(0xffb060) });
    }
    const add = (list, mat, name) => { if (!list.length) return; const g = merge(list); g.applyMatrix4(denMatrix); addMesh(g, mat, true, true, name); };
    add(wood, matWood, 'denWood'); add(logs, matBark, 'denLogs'); add(roof, matWood, 'denRoof'); add(plain, matPlain, 'denPlain'); add(glow, matGlow, 'denGlow');
  })();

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

  mark('mood');

  /* =====================================================================
     LIGHT AND MOOD
     Dusky jungle: green-grey exponential fog, a cool hemisphere fill and a
     low warm sun from behind the map (long soft shadows towards the
     camera). Point lights only at a few warm spots (max 6); the rest of the
     glow is faked with emissive materials and additive halo sprites.
     ===================================================================== */
  const FOG_COL = 0x3c4d45;
  const FOG_DENSITY = 0.0062;
  scene.background = new THREE.Color(FOG_COL);
  scene.fog = new THREE.FogExp2(FOG_COL, FOG_DENSITY);
  const hemi = new THREE.HemisphereLight(0xc8d6bc, 0x2b3524, 1.35);
  root.add(hemi);
  const sunDir = new V3(-0.55, 0.46, -0.7).normalize();
  const sun = new THREE.DirectionalLight(0xffc98c, 2.6);
  sun.position.copy(sunDir).multiplyScalar(150);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  {
    // fit the shadow camera tightly round the map (seen from the sun)
    const cam = new THREE.OrthographicCamera();
    cam.position.copy(sun.position); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
    const inv = cam.matrixWorldInverse;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const x of [-HW - 14, HW + 14]) for (const z of [-HH - 12, HH + 12]) for (const y of [-4, 20]) {
      const p = new V3(x, y, z).applyMatrix4(inv);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    }
    const sc = sun.shadow.camera;
    sc.left = x0; sc.right = x1; sc.bottom = y0; sc.top = y1; sc.near = Math.max(1, -z1 - 5); sc.far = -z0 + 5;
    sc.updateProjectionMatrix();
  }
  root.add(sun); root.add(sun.target);
  const pointLights = [];
  for (const L of lights.slice(0, 6)) {
    const pl = new THREE.PointLight(L.color, L.intensity, L.dist, 2);
    pl.position.set(L.x, L.y, L.z);
    pl.userData.base = L.intensity; pl.userData.flicker = !!L.flicker;
    root.add(pl); pointLights.push(pl);
  }
  if (ruinGlow.length) addMesh(merge(ruinGlow), matGlow, false, false, 'glowBits');

  // Additive sprite points (fireflies and halos). Fog fades them out.
  const pointScale = { value: 520 };
  function glowPoints(positions, sizes, colors, phases, drift, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: pointScale, uFog: { value: FOG_DENSITY }, uDrift: { value: drift } },
      vertexShader: [
        'attribute float aSize; attribute vec3 aColor; attribute float aPhase;',
        'uniform float uTime; uniform float uScale; uniform float uFog; uniform float uDrift;',
        'varying vec3 vCol; varying float vA;',
        'void main(){',
        '  vec3 p = position;',
        '  float t = uTime;',
        '  p += uDrift * vec3(sin(t * 0.37 + aPhase * 6.0) * 0.9 + sin(t * 0.91 + aPhase * 13.0) * 0.35,',
        '                     sin(t * 0.53 + aPhase * 9.0) * 0.45,',
        '                     cos(t * 0.41 + aPhase * 7.0) * 0.9 + cos(t * 0.83 + aPhase * 11.0) * 0.35);',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  float blink = mix(0.85 + 0.15 * sin(t * 1.7 + aPhase * 40.0), smoothstep(0.15, 0.9, sin(t * 1.3 + aPhase * 31.0) * 0.5 + 0.5), uDrift);',
        '  gl_PointSize = min(aSize * uScale / max(1.0, -mv.z), mix(160.0, 14.0, uDrift));',
        '  float d = -mv.z; float fogF = exp(-uFog * uFog * d * d);',
        '  vCol = aColor; vA = blink * fogF;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vCol; varying float vA;',
        'void main(){',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  float a = pow(max(0.0, 1.0 - d), 2.2);',
        '  float core = smoothstep(0.35, 0.0, d);',
        '  gl_FragColor = vec4(vCol * (a + core * 0.6) * vA, 1.0);',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false; pts.renderOrder = 5; pts.name = name;
    root.add(pts);
    return mat;
  }
  const ff = fireflySeeds.slice(0, 320);
  const fireflyMat = glowPoints(
    ff.flatMap(p => [p.x, p.y, p.z]),
    ff.map(() => SR(0.18, 0.32)),
    ff.flatMap(() => { const c = srng() < 0.7 ? C(0xe8e27a) : C(0xffc46a); return [c.r * 1.4, c.g * 1.4, c.b * 1.4]; }),
    ff.map(() => srng()), 1, 'fireflies');
  const haloMat = glowPoints(
    glowSpots.flatMap(g => [g.x, g.y, g.z]),
    glowSpots.map(g => g.size),
    glowSpots.flatMap(g => [g.color.r * 0.55, g.color.g * 0.55, g.color.b * 0.55]),
    glowSpots.map(() => srng()), 0, 'halos');

  /* Low-lying mist: a sheet floating above the ground, thicker in hollows,
     along the river and under the trees, thin over the road. */
  const mistMat = (function () {
    const NXm = 70, NZm = 48, ex = HW + 18, ez = HH + 16;
    const pos = [], al = [], idx = [];
    for (let j = 0; j <= NZm; j++) for (let i = 0; i <= NXm; i++) {
      const x = -ex + 2 * ex * i / NXm, z = -ez + 2 * ez * j / NZm;
      const h = heightAt(x, z);
      let avg = 0; for (const [ox, oz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) avg += heightAt(x + ox, z + oz); avg /= 4;
      const hollow = clamp((avg - h) * 0.6, 0, 1);
      const dr = dRoadAt(x, z), dv = dRiverAt(x, z);
      let a = 0.1 + hollow * 0.45 + (dv < RIVER_HW + 12 ? 0.3 * smooth(RIVER_HW * 0.5, RIVER_HW + 3, dv) * (1 - smooth(RIVER_HW + 3, RIVER_HW + 12, dv)) : 0) + Math.min(1, shadeAt(x, z)) * 0.12;
      a *= 0.35 + 0.65 * smooth(ROAD_HW, ROAD_HW + 6, dr);
      if (edgeDist(x, z) < 0) a = Math.max(a, 0.3);
      a *= 0.25 + 0.75 * smooth(RIVER_HW - 1, RIVER_HW + 2.5, dv);     // keep the water readable
      pos.push(x, h + 0.55 + hollow * 0.4, z);
      al.push(clamp(a, 0, 0.85));
      if (i < NXm && j < NZm) { const k = j * (NXm + 1) + i; idx.push(k, k + NXm + 1, k + 1, k + 1, k + NXm + 1, k + NXm + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aAlpha', new THREE.Float32BufferAttribute(al, 1));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uColor: { value: C(0x9fb0a2) } }]),
      vertexShader: [
        'attribute float aAlpha; varying float vA; varying vec3 vW;',
        '#include <fog_pars_vertex>',
        'void main(){ vA = aAlpha; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;',
        '  vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;',
        '  #include <fog_vertex>',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform vec3 uColor; varying float vA; varying vec3 vW;',
        '#include <fog_pars_fragment>',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);',
        '  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }',
        'void main(){',
        '  vec2 q = vW.xz * 0.07 + vec2(uTime * 0.012, uTime * 0.007);',
        '  float n = vnoise(q) * 0.6 + vnoise(q * 2.3 - vec2(uTime * 0.02, 0.0)) * 0.4;',
        '  float a = vA * smoothstep(0.25, 0.85, n) * 0.5;',
        '  gl_FragColor = vec4(uColor, a);',
        '  #include <colorspace_fragment>',
        '  #include <fog_fragment>',
        '}'
      ].join('\n')
    });
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = 4; m.name = 'mist';
    root.add(m);
    return mat;
  })();

  /* Sky dome (dusky gradient with a warm glow where the sun sets) and two
     rings of distant tree-line silhouettes, so low camera angles never see
     an empty horizon. Both melt into the fog colour. */
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uHorizon: { value: C(FOG_COL) }, uZenith: { value: C(0x24332f) }, uGlow: { value: C(0xc8955a) }, uSun: { value: sunDir.clone() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: [
      'uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uGlow; uniform vec3 uSun; varying vec3 vDir;',
      'void main(){',
      '  float h = clamp(vDir.y, 0.0, 1.0);',
      '  vec3 c = mix(uHorizon, uZenith, smoothstep(0.02, 0.6, h));',
      '  float s = max(dot(normalize(vDir), normalize(vec3(uSun.x, 0.15, uSun.z))), 0.0);',
      '  c += uGlow * pow(s, 6.0) * 0.35 * (1.0 - smoothstep(0.0, 0.5, h)) * smoothstep(-0.02, 0.06, vDir.y);',
      '  gl_FragColor = vec4(c, 1.0);',
      '  #include <colorspace_fragment>',
      '}'
    ].join('\n')
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 12), skyMat);
  sky.name = 'sky'; sky.frustumCulled = false; sky.renderOrder = -10;
  root.add(sky);
  (function treeLines() {
    const cv = canvas(1024, 256), g = cv.getContext('2d');
    g.clearRect(0, 0, 1024, 256);
    for (let pass = 0; pass < 2; pass++) {
      g.fillStyle = pass ? '#ffffff' : '#d8d8d8';
      for (let x = -40; x < 1064; x += TR(22, 50)) {
        const top = TR(60, 150) + pass * 35, w = TR(30, 70);
        // a crown made of a few overlapping lumps, then solid forest below it
        for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(x + TR(-w * 0.6, w * 0.6), top + TR(-12, 18), w * TR(0.3, 0.55), w * TR(0.25, 0.4), 0, 0, TAU); g.fill(); }
        g.fillRect(x - w * 0.75, top + 10, w * 1.5, 256 - top);
      }
    }
    const t = tex(cv, true); t.wrapT = THREE.ClampToEdgeWrapping;
    for (const [r, h, shade, rep] of [[150, 46, 0x22342c, 3], [205, 70, 0x2b3c34, 4]]) {
      const geo = new THREE.CylinderGeometry(r, r, h, 48, 1, true);
      const mat = new THREE.MeshBasicMaterial({ color: shade, map: t, transparent: false, alphaTest: 0.5, side: THREE.BackSide, fog: true });
      t.repeat.set(rep, 1);
      const m = new THREE.Mesh(geo, mat);
      m.position.y = h / 2 - 8;
      m.name = 'treeline'; m.renderOrder = -5;
      root.add(m);
    }
  })();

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
