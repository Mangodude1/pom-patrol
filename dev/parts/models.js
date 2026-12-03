/* ==========================================================================
   MODELS: 3D model factories for Pom Patrol (Pomeranian towers + cat enemies)
   --------------------------------------------------------------------------
   Plain JS, no imports. A global `THREE` must already be in scope.
   Public functions:
     makePom(type)            'barker' | 'sniper' | 'zoomie' | 'snow' | 'alpha'
     makeCat(type)            'tabby' | 'zoom' | 'chonk' | 'shadow' | 'lion'
     animatePom(group,t,firing)
     animateCat(group,t)
     makePortraitSVG(type)    returns an SVG string (64x64) for the shop cards
   Every model faces +Z and has its origin at its feet.
   ========================================================================== */

/* ---------- 1. SHARED CACHES -------------------------------------------
   Creating a new geometry/material for every cat would be slow. Instead we
   build each one once, store it in an object by a key, and reuse it. */
const _MODEL_GEO = {};
const _MODEL_MAT = {};

// Get (or create) a shared material. `opts` can hold opacity / emissive.
function _mat(color, opts) {
  opts = opts || {};
  const key = color + '|' + (opts.opacity || 1) + '|' + (opts.emissive || 0);
  if (!_MODEL_MAT[key]) {
    const m = new THREE.MeshStandardMaterial({ color: color, roughness: 0.9, metalness: 0 });
    if (opts.opacity !== undefined && opts.opacity < 1) {
      m.transparent = true;
      m.opacity = opts.opacity;
      m.depthWrite = false; // avoids see-through sorting glitches
    }
    if (opts.emissive) { m.emissive = new THREE.Color(opts.emissive); m.emissiveIntensity = 1.2; }
    _MODEL_MAT[key] = m;
  }
  return _MODEL_MAT[key];
}

// Shared geometries. Each helper builds a shape once per unique size.
function _sphereGeo(r) {
  const k = 's' + r;
  return _MODEL_GEO[k] || (_MODEL_GEO[k] = new THREE.SphereGeometry(r, 14, 10));
}
function _coneGeo(r, h, seg) {
  const k = 'c' + r + '_' + h + '_' + seg;
  return _MODEL_GEO[k] || (_MODEL_GEO[k] = new THREE.ConeGeometry(r, h, seg));
}
function _boxGeo(w, h, d) {
  const k = 'b' + w + '_' + h + '_' + d;
  return _MODEL_GEO[k] || (_MODEL_GEO[k] = new THREE.BoxGeometry(w, h, d));
}
function _cylGeo(rTop, rBot, h, seg) {
  const k = 'y' + rTop + '_' + rBot + '_' + h + '_' + seg;
  return _MODEL_GEO[k] || (_MODEL_GEO[k] = new THREE.CylinderGeometry(rTop, rBot, h, seg));
}
function _torusGeo(r, tube) {
  const k = 't' + r + '_' + tube;
  return _MODEL_GEO[k] || (_MODEL_GEO[k] = new THREE.TorusGeometry(r, tube, 8, 18));
}
// A cylinder whose pivot is at its TOP end (good for legs that swing).
function _legGeo(r, h) {
  const k = 'leg' + r + '_' + h;
  if (!_MODEL_GEO[k]) {
    const g = new THREE.CylinderGeometry(r, r * 0.9, h, 8);
    g.translate(0, -h / 2, 0);
    _MODEL_GEO[k] = g;
  }
  return _MODEL_GEO[k];
}
// A cylinder that grows upward from y=0 (good for tails).
function _stalkGeo(r, h) {
  const k = 'stalk' + r + '_' + h;
  if (!_MODEL_GEO[k]) {
    const g = new THREE.CylinderGeometry(r * 0.7, r, h, 8);
    g.translate(0, h / 2, 0);
    _MODEL_GEO[k] = g;
  }
  return _MODEL_GEO[k];
}

// Tiny helper: make a mesh, position it, add it to a parent, return it.
// sx/sy/sz are optional stretch factors (turn a sphere into an ellipsoid).
function _put(parent, geo, mat, x, y, z, sx, sy, sz) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (sx !== undefined) m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

const _BLACK = 0x15110e;

/* ---------- 2. POMERANIANS ---------------------------------------------- */

// Colour recipe for each Pom. fur = main colour, light = muzzle/chest/ruff,
// dark = back saddle (optional), size = overall scale.
const _POM_STYLES = {
  barker: { fur: 0xe8943a, light: 0xf6dcae, dark: null,     size: 1.0 },
  sniper: { fur: 0xb98245, light: 0xe0c08c, dark: 0x7a5129, size: 1.0 },
  zoomie: { fur: 0xe6c898, light: 0xf8ecd2, dark: null,     size: 0.95 },
  snow:   { fur: 0xfbfaf3, light: 0xffffff, dark: null,     size: 1.0 },
  alpha:  { fur: 0x7c4121, light: 0xb9814f, dark: 0x4f2a15, size: 1.2 }
};

function makePom(type) {
  const st = _POM_STYLES[type] || _POM_STYLES.barker;
  const fur = _mat(st.fur), light = _mat(st.light), black = _mat(_BLACK);

  const root = new THREE.Group();          // what the game positions/rotates
  const rig = new THREE.Group();           // inner group we hop/breathe
  rig.scale.setScalar(st.size);
  root.add(rig);

  // --- Body: a cluster of overlapping spheres makes the fluffy look.
  const body = new THREE.Group();
  body.position.y = 0.62;
  rig.add(body);
  _put(body, _sphereGeo(0.5), fur, 0, 0.0, 0, 1.0, 0.95, 1.05);       // main fur ball
  _put(body, _sphereGeo(0.34), fur, 0.3, -0.05, -0.1);                // side puffs
  _put(body, _sphereGeo(0.34), fur, -0.3, -0.05, -0.1);
  _put(body, _sphereGeo(0.36), fur, 0, 0.0, -0.32);                   // rump
  _put(body, _sphereGeo(0.34), light, 0, -0.02, 0.38);                // chest ruff
  _put(body, _sphereGeo(0.24), light, 0.22, 0.05, 0.4);
  _put(body, _sphereGeo(0.24), light, -0.22, 0.05, 0.4);
  if (st.dark) _put(body, _sphereGeo(0.36), _mat(st.dark), 0, 0.22, -0.12, 1.1, 0.7, 1.3); // saddle

  // --- Legs: four short fluffy stumps with cream paws.
  const legSpots = [[0.24, 0.3], [-0.24, 0.3], [0.22, -0.3], [-0.22, -0.3]];
  legSpots.forEach(function (p) {
    _put(rig, _sphereGeo(0.17), fur, p[0], 0.2, p[1], 1, 1.2, 1);
    _put(rig, _sphereGeo(0.14), light, p[0], 0.1, p[1] + 0.04, 1, 0.7, 1.2);
  });

  // --- Head group (looks around + hops). Pivot sits at the neck.
  const head = new THREE.Group();
  head.position.set(0, 1.12, 0.38);
  rig.add(head);
  _put(head, _sphereGeo(0.46), fur, 0, 0.05, 0);                      // skull
  _put(head, _sphereGeo(0.28), fur, 0.3, -0.08, 0.06);                // fluffy cheeks
  _put(head, _sphereGeo(0.28), fur, -0.3, -0.08, 0.06);
  _put(head, _sphereGeo(0.3), light, 0, -0.2, 0.12);                  // chin fluff
  _put(head, _sphereGeo(0.2), fur, 0, 0.36, 0.0);                     // forehead tuft
  // snout: small light sphere with a black nose
  _put(head, _sphereGeo(0.19), light, 0, -0.06, 0.4, 1, 0.8, 1.1);
  _put(head, _sphereGeo(0.075), black, 0, 0.0, 0.57, 1.2, 0.9, 1);
  // eyes (shiny dot gives life)
  [-1, 1].forEach(function (s) {
    _put(head, _sphereGeo(0.07), black, s * 0.19, 0.1, 0.38);
    _put(head, _sphereGeo(0.022), _mat(0xffffff), s * 0.19 + s * 0.015, 0.13, 0.44);
    // pointy ears
    const ear = _put(head, _coneGeo(0.17, 0.46, 5), fur, s * 0.26, 0.52, -0.02);
    ear.rotation.z = -s * 0.25;
    const inner = _put(head, _coneGeo(0.1, 0.34, 5), _mat(0xe9b0a0), s * 0.26, 0.5, 0.05);
    inner.rotation.z = -s * 0.25;
  });

  // --- Tail: a puff that curls up and over the back.
  const tail = new THREE.Group();
  tail.position.set(0, 0.82, -0.48);
  rig.add(tail);
  _put(tail, _sphereGeo(0.26), fur, 0, 0.0, -0.05);
  _put(tail, _sphereGeo(0.24), light, 0, 0.22, 0.02);
  _put(tail, _sphereGeo(0.22), fur, 0, 0.4, 0.14);
  _put(tail, _sphereGeo(0.2), light, 0, 0.46, 0.3);

  // --- Accessories per type
  if (type === 'sniper') {
    const olive = _mat(0x6b7a3a), band = _mat(0x4a3320);
    const hat = new THREE.Group();
    hat.position.set(0, 0.5, 0.0);
    head.add(hat);
    _put(hat, _cylGeo(0.4, 0.4, 0.04, 18), olive, 0, 0.0, 0.02);       // brim
    _put(hat, _sphereGeo(0.26), olive, 0, 0.06, 0.0, 1, 0.75, 1);      // dome
    _put(hat, _cylGeo(0.27, 0.27, 0.05, 16), band, 0, 0.04, 0.0);      // hat band
    hat.rotation.x = -0.15;
  }
  if (type === 'zoomie') {
    const red = _mat(0xd9483b);
    // bandana: a ring around the neck plus a pointed flap hanging in front
    const ring = _put(head, _torusGeo(0.36, 0.07), red, 0, -0.34, 0.12);
    ring.rotation.x = Math.PI / 2;
    const flap = _put(head, _coneGeo(0.22, 0.34, 4), red, 0, -0.55, 0.38);
    flap.rotation.set(Math.PI, Math.PI / 4, 0);
  }
  if (type === 'alpha') {
    const leather = _mat(0x3b2616), gold = _mat(0xf2b53a);
    const collar = _put(head, _torusGeo(0.38, 0.07), leather, 0, -0.34, 0.12);
    collar.rotation.x = Math.PI / 2;
    _put(head, _cylGeo(0.09, 0.09, 0.04, 14), gold, 0, -0.5, 0.5).rotation.x = Math.PI / 2;
    // heavy brow tufts make the alpha look serious
    [-1, 1].forEach(function (s) {
      const brow = _put(head, _boxGeo(0.2, 0.05, 0.08), _mat(st.dark), s * 0.17, 0.24, 0.4);
      brow.rotation.z = -s * 0.3;
    });
  }

  root.userData = { type: type, rig: rig, head: head, tail: tail, body: body, baseHeadY: head.position.y, kind: 'pom' };
  return root;
}

// Idle breathing + tail wag + hop when firing.
// `firing` may be true/false, or a 0..1 number (e.g. time left of a shot) for a softer hop.
function animatePom(group, t, firing) {
  const u = group.userData;
  if (!u || u.kind !== 'pom') return;
  const breathe = Math.sin(t * 2.2) * 0.015;
  u.body.scale.set(1 + breathe, 1 + breathe * 1.6, 1 + breathe);
  u.tail.rotation.z = Math.sin(t * 6) * 0.35;                // wag side to side
  u.tail.rotation.y = Math.sin(t * 3) * 0.1;
  let hop = 0;
  if (firing) {
    const amt = typeof firing === 'number' ? firing : 1;
    hop = Math.abs(Math.sin(t * 14)) * 0.22 * amt;           // quick little bounces
  }
  u.rig.position.y = hop;
  u.head.position.y = u.baseHeadY + breathe * 2;
  u.head.rotation.x = firing ? -0.18 : Math.sin(t * 1.3) * 0.03; // tilt up when barking
}

/* ---------- 3. CATS ----------------------------------------------------- */

// Per-type recipe. fur main colour; belly light colour; stripes dark colour.
// size = whole-model scale, slim = body width factor, fat = body roundness.
const _CAT_STYLES = {
  tabby:  { fur: 0x9a6a3a, belly: 0xd8b98a, stripe: 0x4a2f18, size: 1.0,  slim: 1.0,  fat: 1.0 },
  zoom:   { fur: 0xc4c8c4, belly: 0xeceee9, stripe: null,     size: 0.95, slim: 0.72, fat: 0.85 },
  chonk:  { fur: 0xee8a2e, belly: 0xffd9a0, stripe: 0xc4621c, size: 1.6,  slim: 1.0,  fat: 1.35 },
  shadow: { fur: 0x1c1b1a, belly: 0x2a2826, stripe: null,     size: 1.05, slim: 0.9,  fat: 1.0, ghost: true },
  lion:   { fur: 0xd0a560, belly: 0xecd49a, stripe: null,     size: 2.5,  slim: 1.05, fat: 1.1 }
};

function makeCat(type) {
  const st = _CAT_STYLES[type] || _CAT_STYLES.tabby;
  const opts = st.ghost ? { opacity: 0.55 } : {};
  const fur = _mat(st.fur, opts), belly = _mat(st.belly, opts);
  const eyeMat = st.ghost ? _mat(0xffb000, { emissive: 0xffa000 }) : _mat(type === 'lion' ? 0x3a2a10 : 0xf0e060);
  const pupil = _mat(_BLACK);
  const pinkNose = _mat(st.ghost ? 0x2a2826 : 0xe58e8e, opts);

  const root = new THREE.Group();
  const inner = new THREE.Group();   // scaled so `root.scale` stays free for the game
  inner.scale.setScalar(st.size);
  root.add(inner);

  const w = st.slim * st.fat;        // body width factor
  const bodyY = 0.72;

  // --- Body group (bobs while walking). Contains torso, head and tail.
  const body = new THREE.Group();
  body.position.y = bodyY;
  inner.add(body);
  _put(body, _sphereGeo(0.4), fur, 0, 0, 0, 0.95 * w, 0.82 * st.fat, 1.4);      // long torso
  _put(body, _sphereGeo(0.34), belly, 0, -0.14 * st.fat, 0.05, 0.85 * w, 0.6 * st.fat, 1.3); // belly

  // Stripes: thin dark boxes laid across the back.
  if (type === 'tabby' || type === 'chonk') {
    const sm = _mat(st.stripe);
    [-0.34, -0.14, 0.06, 0.26].forEach(function (z) {
      const fall = Math.sqrt(Math.max(0, 1 - Math.pow(z / 0.56, 2)));   // body narrows toward the ends
      const topY = 0.4 * 0.82 * st.fat * fall;
      const halfW = 0.38 * w * fall;
      _put(body, _boxGeo(halfW * 0.9, 0.05, 0.075), sm, 0, topY - 0.012, z);
      // side stripes sit just inside the fur surface
      [-1, 1].forEach(function (s2) {
        const sd = _put(body, _boxGeo(0.04, 0.16, 0.07), sm, s2 * (halfW - 0.015), 0.06 * st.fat, z);
        sd.rotation.z = s2 * 0.25;
      });
    });
  }

  // Head
  const headY = 0.2, headZ = 0.62;
  const head = new THREE.Group();
  head.position.set(0, headY, headZ);
  body.add(head);
  const hs = type === 'zoom' ? 0.9 : 1;
  _put(head, _sphereGeo(0.31), fur, 0, 0.0, 0, 1.1 * hs, 0.95 * hs, 1.0 * hs);
  _put(head, _sphereGeo(0.15), belly, 0, -0.08, 0.24, 1.1, 0.8, 1.0);          // muzzle
  _put(head, _sphereGeo(0.045), pinkNose, 0, -0.02, 0.37);
  [-1, 1].forEach(function (s) {
    _put(head, _sphereGeo(0.075), eyeMat, s * 0.14, 0.07, 0.25, 1, 1.15, 0.7);
    if (!st.ghost) _put(head, _boxGeo(0.025, 0.09, 0.02), pupil, s * 0.14, 0.07, 0.3); // slit pupil
    // triangle ears: 3-sided cones look like flat triangles
    const ear = _put(head, _coneGeo(0.11, 0.26, 3), fur, s * 0.2, 0.3, -0.02);
    ear.rotation.z = -s * 0.22;
    if (!st.ghost && type !== 'lion') _put(head, _coneGeo(0.06, 0.16, 3), _mat(0xe9a0a0), s * 0.2, 0.28, 0.03).rotation.z = -s * 0.22;
  });
  if (type === 'tabby') {
    // forehead stripes
    [-0.06, 0, 0.06].forEach(function (x) { _put(head, _boxGeo(0.025, 0.1, 0.02), _mat(st.stripe), x, 0.25, 0.14).rotation.x = -0.6; });
  }
  if (type === 'chonk') {
    _put(head, _sphereGeo(0.18), fur, 0.22, -0.08, 0.1);                       // jowls
    _put(head, _sphereGeo(0.18), fur, -0.22, -0.08, 0.1);
  }

  // Lion: dark mane ring + armour plates
  if (type === 'lion') {
    const mane = _mat(0x4a2a12), maneLight = _mat(0x6a3d1a);
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const mx = Math.cos(a) * 0.36, my = Math.sin(a) * 0.36;
      _put(head, _sphereGeo(0.19), i % 2 ? mane : maneLight, mx, my, -0.12);
      const spike = _put(head, _coneGeo(0.1, 0.26, 5), mane, Math.cos(a) * 0.5, Math.sin(a) * 0.5, -0.14);
      spike.rotation.z = a - Math.PI / 2;
    }
    _put(head, _sphereGeo(0.34), mane, 0, 0, -0.2);
    // armour: grey plates (no blue) on shoulders and a helmet crest
    const steel = _mat(0x8c8a80), rim = _mat(0xf2b53a);
    [-1, 1].forEach(function (s) {
      _put(body, _boxGeo(0.14, 0.12, 0.5), steel, s * 0.34, 0.3, 0.1).rotation.z = -s * 0.5;
    });
    _put(body, _boxGeo(0.5, 0.06, 0.2), steel, 0, 0.36, 0.05);
    _put(head, _boxGeo(0.07, 0.07, 0.3), rim, 0, 0.3, 0.1);                    // gold brow band
  }

  // Tail: pivot at the rump, stalk grows upward then we lean it back.
  const tail = new THREE.Group();
  tail.position.set(0, 0.05, -0.55);
  body.add(tail);
  const tl = type === 'zoom' ? 0.7 : 0.55;
  const stalk = _put(tail, _stalkGeo(0.1, tl), fur, 0, 0, 0);
  stalk.rotation.x = -0.9;                                                      // lean backwards
  const tip = _put(tail, _sphereGeo(0.09), type === 'tabby' ? _mat(st.stripe) : (type === 'lion' ? _mat(0x4a2a12) : fur),
    0, Math.cos(0.9) * tl, -Math.sin(0.9) * tl);
  if (type === 'lion') tip.scale.setScalar(1.7);
  if (type === 'tabby') {
    // dark rings on the tail
    [0.35, 0.6, 0.85].forEach(function (f) {
      const r = _put(tail, _torusGeo(0.085, 0.03), _mat(st.stripe), 0, Math.cos(0.9) * tl * f, -Math.sin(0.9) * tl * f);
      r.rotation.x = Math.PI / 2 - 0.9;
    });
  }

  // Legs: pivot at the hip so rotation.x swings them. Order: FL, FR, BL, BR.
  const legs = [];
  const lx = 0.2 * w, legLen = 0.5;
  [[lx, 0.36], [-lx, 0.36], [lx, -0.36], [-lx, -0.36]].forEach(function (p) {
    const leg = new THREE.Group();
    leg.position.set(p[0], bodyY - 0.12, p[1]);
    inner.add(leg);
    _put(leg, _legGeo(0.085, legLen), fur, 0, 0, 0);
    _put(leg, _sphereGeo(0.1), belly, 0, -legLen, 0.03, 1, 0.7, 1.3);          // paw
    legs.push(leg);
  });

  root.userData = {
    type: type, kind: 'cat', body: body, tail: tail, legs: legs, head: head,
    bodyY: bodyY * 1, height: 1.2 * st.size, phase: Math.random() * 6.28,
    speedScale: type === 'zoom' ? 1.6 : (type === 'chonk' || type === 'lion' ? 0.6 : 1)
  };
  return root;
}

// Walk cycle: body bob, diagonal leg swing, tail sway.
function animateCat(group, t) {
  const u = group.userData;
  if (!u || u.kind !== 'cat') return;
  const s = t * 8 * u.speedScale + u.phase;
  const swing = 0.65;
  const phases = [0, Math.PI, Math.PI, 0];            // diagonal pairs move together
  for (let i = 0; i < u.legs.length; i++) u.legs[i].rotation.x = Math.sin(s + phases[i]) * swing;
  u.body.position.y = u.bodyY + Math.abs(Math.sin(s)) * 0.05;
  u.body.rotation.z = Math.sin(s) * 0.03;             // tiny side roll
  u.tail.rotation.y = Math.sin(t * 3 + u.phase) * 0.5; // sway
  u.tail.rotation.x = Math.sin(t * 2 + u.phase) * 0.08;
}

/* ---------- 4. SHOP PORTRAITS (SVG) -------------------------------------
   Flat shapes only, no gradients. 64x64 viewBox. Palette matches SPEC.md. */
function makePortraitSVG(type) {
  const P = {
    barker: { fur: '#e8943a', light: '#f6dcae' },
    sniper: { fur: '#b98245', light: '#e0c08c' },
    zoomie: { fur: '#e6c898', light: '#f8ecd2' },
    snow:   { fur: '#fbfaf3', light: '#ffffff' },
    alpha:  { fur: '#7c4121', light: '#b9814f' }
  }[type] || { fur: '#e8943a', light: '#f6dcae' };
  const ink = '#0e1510', bg = '#2f5a36';
  const s = [];
  s.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">');
  s.push('<rect x="0" y="0" width="64" height="64" rx="10" fill="' + bg + '"/>');
  // ears (behind head)
  s.push('<polygon points="12,28 14,6 29,20" fill="' + P.fur + '" stroke="' + ink + '" stroke-width="2" stroke-linejoin="round"/>');
  s.push('<polygon points="52,28 50,6 35,20" fill="' + P.fur + '" stroke="' + ink + '" stroke-width="2" stroke-linejoin="round"/>');
  s.push('<polygon points="16,23 17,13 24,20" fill="#e9b0a0"/><polygon points="48,23 47,13 40,20" fill="#e9b0a0"/>');
  // fluffy head: overlapping circles
  s.push('<g fill="' + P.fur + '" stroke="' + ink + '" stroke-width="2">');
  s.push('<circle cx="32" cy="36" r="21"/><circle cx="15" cy="42" r="10"/><circle cx="49" cy="42" r="10"/>');
  s.push('</g>');
  s.push('<circle cx="32" cy="36" r="19" fill="' + P.fur + '"/><circle cx="16" cy="42" r="8.5" fill="' + P.fur + '"/><circle cx="48" cy="42" r="8.5" fill="' + P.fur + '"/>');
  // muzzle + chin
  s.push('<ellipse cx="32" cy="48" rx="10" ry="8" fill="' + P.light + '"/>');
  s.push('<ellipse cx="32" cy="43" rx="6" ry="4.5" fill="' + P.light + '"/>');
  // eyes + nose
  s.push('<circle cx="23" cy="34" r="3" fill="' + ink + '"/><circle cx="41" cy="34" r="3" fill="' + ink + '"/>');
  s.push('<circle cx="24" cy="33" r="1" fill="#fff"/><circle cx="42" cy="33" r="1" fill="#fff"/>');
  s.push('<ellipse cx="32" cy="42" rx="3.2" ry="2.4" fill="' + ink + '"/>');
  s.push('<path d="M32 44 L32 47 M32 47 Q29 50 26 48 M32 47 Q35 50 38 48" stroke="' + ink + '" stroke-width="1.5" fill="none" stroke-linecap="round"/>');
  // per-type accessories
  if (type === 'sniper') {
    s.push('<ellipse cx="32" cy="17" rx="19" ry="4" fill="#6b7a3a" stroke="' + ink + '" stroke-width="2"/>');
    s.push('<path d="M19 17 Q20 5 32 5 Q44 5 45 17 Z" fill="#6b7a3a" stroke="' + ink + '" stroke-width="2" stroke-linejoin="round"/>');
    s.push('<rect x="20" y="13" width="24" height="3" fill="#4a3320"/>');
  } else if (type === 'zoomie') {
    s.push('<path d="M10 52 Q32 62 54 52 L54 58 Q32 68 10 58 Z" fill="#d9483b" stroke="' + ink + '" stroke-width="2" stroke-linejoin="round"/>');
    s.push('<polygon points="25,58 39,58 32,64" fill="#d9483b" stroke="' + ink + '" stroke-width="2" stroke-linejoin="round"/>');
  } else if (type === 'alpha') {
    s.push('<path d="M12 54 Q32 64 52 54 L52 59 Q32 69 12 59 Z" fill="#3b2616" stroke="' + ink + '" stroke-width="2" stroke-linejoin="round"/>');
    s.push('<circle cx="32" cy="62" r="3.5" fill="#f2b53a" stroke="' + ink + '" stroke-width="1.5"/>');
    s.push('<path d="M19 28 L28 31 M45 28 L36 31" stroke="#4f2a15" stroke-width="3" stroke-linecap="round"/>');
  } else if (type === 'snow') {
    // soft grey-green outline strokes on the white fur so it reads on the green card
    s.push('<circle cx="14" cy="9" r="2" fill="#f4ead2"/><circle cx="52" cy="12" r="1.6" fill="#f4ead2"/><circle cx="8" cy="22" r="1.4" fill="#f4ead2"/>');
  }
  s.push('</svg>');
  return s.join('');
}
