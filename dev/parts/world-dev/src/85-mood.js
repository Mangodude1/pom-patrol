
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
