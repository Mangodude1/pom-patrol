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
