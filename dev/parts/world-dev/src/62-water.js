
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
