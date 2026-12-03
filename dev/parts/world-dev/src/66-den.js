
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
