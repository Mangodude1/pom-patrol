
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
