/* 3D scenes: the hero robot arm and the quadruped "digital twin".
   js/main.js imports this module on demand, and only when WebGL is available.
   Everything is procedural (no model files), so the only download is three.js. */
import * as THREE from './vendor/three.module.min.js';

const COL = { cyan: 0x00e5ff, orange: 0xff6b1a, green: 0x39ff88, bg: 0x05080d };
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isSmall = () => innerWidth < 760 || matchMedia('(pointer: coarse)').matches;
const deg = r => (r * 180 / Math.PI).toFixed(1);

/* ---------------------------------------------------------------- helpers */
function makeRenderer(canvas) {
  const small = isSmall();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.25 : 1.5));
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

/* Calls step(dt) every frame, but only while `el` is on screen and the tab is visible. */
function runLoop(el, step) {
  let onScreen = false, raf = 0, last = 0;
  const tick = now => {
    raf = 0;
    if (!onScreen || document.hidden) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    step(dt);
    raf = requestAnimationFrame(tick);
  };
  const kick = () => { if (!raf && onScreen && !document.hidden) { last = 0; raf = requestAnimationFrame(tick); } };
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; kick(); }).observe(el);
  document.addEventListener('visibilitychange', kick);
}

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0x8ff3ff, 0x05080d, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(3, 6, 4);
  scene.add(key);
}

const mats = {
  solid: new THREE.MeshLambertMaterial({ color: 0x173049 }),
  edge: new THREE.LineBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.9 }),
  edgeDim: new THREE.LineBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.35 }),
  solidDim: new THREE.MeshLambertMaterial({ color: 0x0c1824 }),
  joint: new THREE.MeshLambertMaterial({ color: COL.orange, emissive: 0x6a2200 }),
  glow: new THREE.MeshBasicMaterial({ color: COL.orange }),
  eye: new THREE.MeshBasicMaterial({ color: COL.cyan }),
};

/* A "hologram" part: a dark shaded solid with glowing cyan edges. */
function holo(geometry, solid = mats.solid, edge = mats.edge) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geometry, solid));
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 25), edge));
  return g;
}

/* A motor/joint: orange cylinder whose axis lies along `axis` ('x' | 'z'). */
function joint(radius, width, axis = 'z') {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20), mats.joint);
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  else m.rotation.z = Math.PI / 2;
  return m;
}

/* Soft round sprite used for points and the glow under the robot. */
function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function grid(size, divisions, opacity) {
  const g = new THREE.GridHelper(size, divisions, COL.cyan, COL.cyan);
  g.material.transparent = true;
  g.material.opacity = opacity;
  g.material.depthWrite = false;
  return g;
}

/* =========================================================================
   HERO: 4-DOF robot arm (base yaw + shoulder, elbow, wrist) that reaches
   for the cursor, solved analytically each frame.
   ========================================================================= */
export function initHeroArm({ hero, readout, onReady }) {
  const canvas = document.createElement('canvas');
  canvas.id = 'arm-3d';
  canvas.setAttribute('aria-hidden', 'true');
  hero.prepend(canvas);

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(COL.bg, 8, 24);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 3.4, 13);
  camera.lookAt(0, 2.7, 0);
  addLights(scene);
  scene.add(grid(60, 60, 0.16));

  // Arm, in "arm units"; the whole group is scaled to fit the hero.
  const L = [1.25, 1.05, 0.5];
  const H0 = 0.6; // shoulder height
  const arm = new THREE.Group();
  scene.add(arm);

  const base = holo(new THREE.CylinderGeometry(0.42, 0.52, 0.22, 24));
  base.position.y = 0.11;
  arm.add(base);
  const yaw = new THREE.Group();
  yaw.position.y = 0.22;
  arm.add(yaw);
  const turret = holo(new THREE.CylinderGeometry(0.28, 0.34, H0 - 0.22, 24));
  turret.position.y = (H0 - 0.22) / 2;
  yaw.add(turret);

  const link = (len, t) => { const g = holo(new THREE.BoxGeometry(len, t, t * 0.9)); g.position.x = len / 2; return g; };
  const j1 = new THREE.Group(); j1.position.y = H0 - 0.22; yaw.add(j1);
  j1.add(joint(0.2, 0.44), link(L[0], 0.24));
  const j2 = new THREE.Group(); j2.position.x = L[0]; j1.add(j2);
  j2.add(joint(0.16, 0.36), link(L[1], 0.19));
  const j3 = new THREE.Group(); j3.position.x = L[1]; j2.add(j3);
  j3.add(joint(0.12, 0.3), link(L[2], 0.14));
  const tool = new THREE.Group(); tool.position.x = L[2]; j3.add(tool);
  for (const s of [-1, 1]) {
    const f = holo(new THREE.BoxGeometry(0.2, 0.035, 0.08));
    f.position.set(0.1, s * 0.07, 0);
    tool.add(f);
  }
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), mats.glow);
  tip.position.x = 0.12;
  tool.add(tip);

  // Target reticle (follows the smoothed target).
  const reticle = new THREE.Group();
  reticle.add(new THREE.Mesh(new THREE.RingGeometry(0.14, 0.17, 32),
    new THREE.MeshBasicMaterial({ color: COL.orange, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })));
  reticle.add(new THREE.Mesh(new THREE.CircleGeometry(0.03, 12), mats.glow));
  arm.add(reticle);

  // Fading trail behind the tool tip.
  const TRAIL = 90;
  const trailPos = new Float32Array(TRAIL * 3);
  const trailCol = new Float32Array(TRAIL * 3);
  for (let i = 0; i < TRAIL; i++) {
    const k = (i / (TRAIL - 1)) ** 2;
    trailCol.set([0, 0.9 * k, k], i * 3);
  }
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  trail.frustumCulled = false;
  scene.add(trail);

  // Drifting dust / point-cloud particles.
  const N = isSmall() ? 160 : 380;
  const dust = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) dust.set([(Math.random() - 0.5) * 26, Math.random() * 9, -12 + Math.random() * 16], i * 3);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({
    size: 0.07, map: radialTexture(), color: COL.cyan, transparent: true, opacity: 0.55,
    depthWrite: false, blending: THREE.AdditiveBlending,
  })));

  // ---- layout: put the base where the 2D arm's base was, size it to the hero
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const reachPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let W = 0, H = 0, scale = 1;
  const toPlane = (px, py, plane, out) => {
    ndc.set((px / W) * 2 - 1, -(py / H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(plane, out);
  };
  function layout() {
    const w = hero.clientWidth, h = hero.clientHeight;
    if (!w || !h || (w === W && h === H)) return; // hidden or unchanged
    W = w; H = h;
    renderer.setSize(W, H, false); // this clears the canvas, so redraw below
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    toPlane(W * (W < 980 ? 0.86 : 0.545), H * 0.985, ground, arm.position);
    const d = camera.position.distanceTo(arm.position);
    const visH = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    scale = (visH * Math.min(0.5, (W / H) * 0.38)) / (L[0] + L[1] + L[2] + H0);
    arm.scale.setScalar(scale);
    reachPlane.constant = -(arm.position.z + 0.5 * scale);
    renderer.render(scene, camera);
  }
  new ResizeObserver(layout).observe(hero);
  layout();

  // ---- input
  const target = new THREE.Vector3(-1.4, 1.8, 0.9);
  const goal = target.clone();
  const hit = new THREE.Vector3();
  let lastMove = -1e9;
  hero.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const r = canvas.getBoundingClientRect();
    if (toPlane(e.clientX - r.left, e.clientY - r.top, reachPlane, hit)) {
      goal.copy(hit).sub(arm.position).divideScalar(scale);
      lastMove = performance.now();
    }
  });

  // ---- analytic IK
  const q = [0, 0, 0, 0];
  function solve(t) {
    const y = Math.max(t.y, 0.12);
    q[0] = Math.atan2(-t.z, t.x);
    const r = Math.max(Math.hypot(t.x, t.z), 0.55);
    const h = y - H0;
    const phi = THREE.MathUtils.clamp(Math.atan2(h, r) - 0.7, -1.45, 0.3); // tool pitch
    let wx = r - L[2] * Math.cos(phi), wy = h - L[2] * Math.sin(phi);
    const d = Math.hypot(wx, wy), max = L[0] + L[1] - 1e-3, min = Math.abs(L[0] - L[1]) + 1e-3;
    const dc = THREE.MathUtils.clamp(d, min, max);
    wx *= dc / d; wy *= dc / d;
    const c = (dc * dc - L[0] ** 2 - L[1] ** 2) / (2 * L[0] * L[1]);
    const beta = Math.acos(THREE.MathUtils.clamp(c, -1, 1));
    q[2] = -beta; // elbow up
    q[1] = Math.atan2(wy, wx) + Math.atan2(L[1] * Math.sin(beta), L[0] + L[1] * Math.cos(beta));
    q[3] = phi - q[1] - q[2];
    yaw.rotation.y = q[0];
    j1.rotation.z = q[1];
    j2.rotation.z = q[2];
    j3.rotation.z = q[3];
  }

  const tipWorld = new THREE.Vector3();
  let t = 0, frame = 0;
  function step(dt) {
    t += dt;
    frame++;
    if (performance.now() - lastMove > 4000) {
      goal.set(Math.sin(t * 0.5) * 1.9, H0 + 1.25 + Math.sin(t * 0.9) * 0.65, 0.9 + Math.sin(t * 0.37) * 0.5);
    }
    target.lerp(goal, 1 - Math.exp(-dt * 5));
    solve(target);
    reticle.position.copy(target);
    reticle.quaternion.copy(camera.quaternion);

    tip.getWorldPosition(tipWorld);
    trailPos.copyWithin(0, 3);
    trailPos.set([tipWorld.x, tipWorld.y, tipWorld.z], (TRAIL - 1) * 3);
    trailGeo.attributes.position.needsUpdate = true;

    for (let i = 1; i < dust.length; i += 3) { dust[i] += dt * 0.12; if (dust[i] > 9) dust[i] = 0; }
    dustGeo.attributes.position.needsUpdate = true;

    if (readout && frame % 6 === 1) {
      readout.innerHTML = 'IK SOLVER · ANALYTIC 4-DOF<br>' +
        `θ1 <b>${deg(q[0])}°</b> θ2 <b>${deg(q[1])}°</b> θ3 <b>${deg(q[2])}°</b> θ4 <b>${deg(q[3])}°</b><br>` +
        `TARGET <b>(${target.x.toFixed(2)}, ${target.y.toFixed(2)}, ${target.z.toFixed(2)})</b>`;
    }
    renderer.render(scene, camera);
  }

  // Seed the trail at the tip so it doesn't streak in from the origin.
  solve(target);
  tip.getWorldPosition(tipWorld);
  for (let i = 0; i < TRAIL; i++) trailPos.set([tipWorld.x, tipWorld.y, tipWorld.z], i * 3);
  step(0);
  hero.classList.add('three');
  if (onReady) onReady();
  runLoop(hero, step);
}

/* =========================================================================
   DIGITAL TWIN: a 12-DOF quadruped walking a figure-8 with a spinning LiDAR.
   ========================================================================= */
const GAITS = {
  //        speed m/s, step Hz, duty factor, phase offsets [FL, FR, RL, RR], foot lift m
  stand: { v: 0, f: 1.0, duty: 1, off: [0, 0, 0, 0], lift: 0 },
  walk: { v: 0.3, f: 1.1, duty: 0.75, off: [0.25, 0.75, 0, 0.5], lift: 0.06 },
  trot: { v: 0.62, f: 2.1, duty: 0.5, off: [0, 0.5, 0.5, 0], lift: 0.075 },
};

const OBSTACLES = {
  boxes: [
    { c: [0, 0.3, 2.3], s: [1.2, 0.6, 0.5] },
    { c: [0, 0.4, -2.45], s: [0.6, 0.8, 0.6] },
    { c: [3.7, 0.5, 1.1], s: [0.5, 1.0, 1.6] },
    { c: [-3.6, 0.35, -1.1], s: [0.8, 0.7, 0.8] },
    { c: [-3.4, 0.25, 1.9], s: [0.5, 0.5, 0.5] },
    { c: [0.4, 0.6, -3.7], s: [5.5, 1.2, 0.15] },
  ],
  pillars: [
    { c: [1.55, 0], r: 0.18, h: 1.3 },
    { c: [-1.55, 0], r: 0.18, h: 1.3 },
    { c: [2.7, -2.3], r: 0.25, h: 0.9 },
  ],
};
for (const b of OBSTACLES.boxes) {
  b.min = b.c.map((v, i) => v - b.s[i] / 2);
  b.max = b.c.map((v, i) => v + b.s[i] / 2);
}

/* Distance along ray (o + t·d) to the nearest obstacle or the ground, or Infinity. */
function castRay(o, d, maxT) {
  let best = maxT;
  if (d[1] < -1e-4) best = Math.min(best, -o[1] / d[1]);
  for (const b of OBSTACLES.boxes) {
    let t0 = 0, t1 = best;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < b.min[i] || o[i] > b.max[i]) { t0 = Infinity; break; } continue; }
      let a = (b.min[i] - o[i]) / d[i], c = (b.max[i] - o[i]) / d[i];
      if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, c);
      if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 < best) best = t0;
  }
  for (const p of OBSTACLES.pillars) {
    const ox = o[0] - p.c[0], oz = o[2] - p.c[1];
    const A = d[0] * d[0] + d[2] * d[2];
    if (A < 1e-9) continue;
    const B = ox * d[0] + oz * d[2], C = ox * ox + oz * oz - p.r * p.r;
    const disc = B * B - A * C;
    if (disc < 0) continue;
    const tt = (-B - Math.sqrt(disc)) / A;
    if (tt > 0 && tt < best) { const y = o[1] + tt * d[1]; if (y >= 0 && y <= p.h) best = tt; }
  }
  return best < maxT ? best : Infinity;
}

export function initTwin({ stage, canvas, readout, controls, initialGait }) {
  const small = isSmall();
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(COL.bg, 5, 13);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 60);
  addLights(scene);
  scene.add(grid(24, 48, 0.2));
  const fine = grid(24, 240, 0.05);
  fine.position.y = -0.001;
  scene.add(fine);

  // ---- environment
  for (const b of OBSTACLES.boxes) {
    const m = holo(new THREE.BoxGeometry(...b.s), mats.solidDim, mats.edgeDim);
    m.position.set(...b.c);
    scene.add(m);
  }
  for (const p of OBSTACLES.pillars) {
    const m = holo(new THREE.CylinderGeometry(p.r, p.r, p.h, 20), mats.solidDim, mats.edgeDim);
    m.position.set(p.c[0], p.h / 2, p.c[1]);
    scene.add(m);
  }

  // Planned path: figure-8 (lemniscate of Gerono).
  const R = 2.2;
  const pathAt = u => [R * Math.sin(u), R * Math.sin(u) * Math.cos(u)];
  const pathPts = [];
  for (let i = 0; i < 200; i++) { const [x, z] = pathAt((i / 200) * Math.PI * 2); pathPts.push(new THREE.Vector3(x, 0.005, z)); }
  const pathLine = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pathPts),
    new THREE.LineDashedMaterial({ color: COL.cyan, dashSize: 0.08, gapSize: 0.07, transparent: true, opacity: 0.45 }));
  pathLine.computeLineDistances();
  scene.add(pathLine);

  // ---- robot
  const L1 = 0.24, L2 = 0.24, FOOT = 0.022;
  const robot = new THREE.Group();
  scene.add(robot);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.9),
    new THREE.MeshBasicMaterial({ map: radialTexture('rgba(0,229,255,0.35)', 'rgba(0,229,255,0)'), transparent: true, depthWrite: false }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.003;
  robot.add(halo);

  const body = new THREE.Group();
  robot.add(body);
  body.add(holo(new THREE.BoxGeometry(0.62, 0.12, 0.24)));
  const deck = holo(new THREE.BoxGeometry(0.4, 0.025, 0.16));
  deck.position.y = 0.072;
  body.add(deck);
  const head = holo(new THREE.BoxGeometry(0.05, 0.07, 0.17));
  head.position.set(0.325, 0.005, 0);
  body.add(head);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.014, 12), mats.eye);
    eye.rotation.y = Math.PI / 2;
    eye.position.set(0.351, 0.01, s * 0.045);
    body.add(eye);
  }
  const puck = new THREE.Group();
  puck.position.set(0.14, 0.11, 0);
  body.add(puck);
  puck.add(holo(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 20)));
  const spinner = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.012, 20), mats.joint);
  spinner.position.y = 0.012;
  puck.add(spinner);
  const lidarOrigin = new THREE.Object3D();
  lidarOrigin.position.y = 0.03;
  puck.add(lidarOrigin);

  // Legs: FL, FR, RL, RR. Body frame: +x forward, +y up, -z left.
  const legs = [[1, -1], [1, 1], [-1, -1], [-1, 1]].map(([fx, s]) => {
    const hip = new THREE.Group();
    hip.position.set(fx * 0.25, -0.01, s * 0.1);
    body.add(hip);
    hip.add(joint(0.042, 0.09, 'x'));
    const thigh = new THREE.Group();
    thigh.position.z = s * 0.075;
    hip.add(thigh);
    thigh.add(joint(0.045, 0.05, 'z'));
    const tl = holo(new THREE.BoxGeometry(0.05, L1, 0.04));
    tl.position.y = -L1 / 2;
    thigh.add(tl);
    const knee = new THREE.Group();
    knee.position.y = -L1;
    thigh.add(knee);
    knee.add(joint(0.03, 0.045, 'z'));
    const cl = holo(new THREE.BoxGeometry(0.03, L2, 0.03));
    cl.position.y = -L2 / 2;
    knee.add(cl);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(FOOT, 12, 8), mats.joint);
    foot.position.y = -L2;
    knee.add(foot);
    return { hip, thigh, knee, foot: new THREE.Vector3(0, -0.33, 0), a: 0, b: 0 };
  });

  // 2-link leg IK in the hip frame. The knee bends backward (like most quadrupeds).
  function legIK(leg, fx, fy, fz) {
    leg.hip.rotation.x = Math.atan2(-fz, -fy);
    const sy = -Math.hypot(fy, fz);
    let d = Math.hypot(fx, sy);
    d = Math.min(d, L1 + L2 - 1e-4);
    const b = Math.acos(THREE.MathUtils.clamp((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1));
    const a = Math.atan2(fx, -sy) - Math.atan2(L2 * Math.sin(b), L1 + L2 * Math.cos(b));
    leg.thigh.rotation.z = leg.a = a;
    leg.knee.rotation.z = leg.b = b;
  }

  // ---- LiDAR point cloud (ring buffer of hits that fade out)
  const MAXP = small ? 3500 : 7000, LIFE = 2.2;
  const cPos = new Float32Array(MAXP * 3).fill(0);
  const cBase = new Float32Array(MAXP * 3);
  const cCol = new Float32Array(MAXP * 3);
  const cBirth = new Float32Array(MAXP).fill(-1e9);
  let cHead = 0, cCount = 0;
  const cloudGeo = new THREE.BufferGeometry();
  cloudGeo.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
  cloudGeo.setAttribute('color', new THREE.BufferAttribute(cCol, 3));
  const cloud = new THREE.Points(cloudGeo, new THREE.PointsMaterial({
    size: small ? 0.05 : 0.04, map: radialTexture(), vertexColors: true, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  cloud.frustumCulled = false;
  scene.add(cloud);

  const MAXB = 160;
  const beamPos = new Float32Array(MAXB * 6);
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.BufferAttribute(beamPos, 3));
  const beams = new THREE.LineSegments(beamGeo, new THREE.LineBasicMaterial({ color: COL.green, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
  beams.frustumCulled = false;
  scene.add(beams);

  const CHANNELS = 16, EL_MIN = -0.42, EL_MAX = 0.1, AZ_STEP = (small ? 1.8 : 1.2) * Math.PI / 180, RANGE = 7;
  const o = new THREE.Vector3();
  let sweep = 0;
  function scan(from, to, now, withBeams) {
    lidarOrigin.getWorldPosition(o);
    const oa = [o.x, o.y, o.z], d = [0, 0, 0];
    let nb = 0;
    for (let az = from; az < to; az += AZ_STEP) {
      const ca = Math.cos(az), sa = Math.sin(az);
      for (let c = 0; c < CHANNELS; c++) {
        const el = EL_MIN + (EL_MAX - EL_MIN) * (c / (CHANNELS - 1));
        const ce = Math.cos(el);
        d[0] = ca * ce; d[1] = Math.sin(el); d[2] = -sa * ce;
        const t = castRay(oa, d, RANGE);
        if (t === Infinity) continue;
        const j = (Math.random() - 0.5) * 0.02;
        const x = o.x + d[0] * (t + j), y = Math.max(o.y + d[1] * (t + j), 0.002), z = o.z + d[2] * (t + j);
        const i3 = cHead * 3;
        cPos[i3] = x; cPos[i3 + 1] = y; cPos[i3 + 2] = z;
        const k = Math.min(y / 1.2, 1); // ground = green, taller hits shift toward cyan
        cBase[i3] = 0.22 * (1 - k); cBase[i3 + 1] = 1; cBase[i3 + 2] = 0.53 + 0.47 * k;
        if (y < 0.01) { cBase[i3] *= 0.55; cBase[i3 + 1] *= 0.55; cBase[i3 + 2] *= 0.55; }
        cBirth[cHead] = now;
        cHead = (cHead + 1) % MAXP;
        cCount = Math.min(cCount + 1, MAXP);
        if (withBeams && nb < MAXB && c % 3 === 0) {
          beamPos.set([o.x, o.y, o.z, x, y, z], nb * 6);
          nb++;
        }
      }
    }
    beamGeo.setDrawRange(0, nb * 2);
    beamGeo.attributes.position.needsUpdate = true;
    cloudGeo.attributes.position.needsUpdate = true;
  }
  function fadeCloud(now) {
    for (let i = 0; i < MAXP; i++) {
      const k = Math.max(0, 1 - (now - cBirth[i]) / LIFE);
      const i3 = i * 3;
      cCol[i3] = cBase[i3] * k; cCol[i3 + 1] = cBase[i3 + 1] * k; cCol[i3 + 2] = cBase[i3 + 2] * k;
    }
    cloudGeo.attributes.color.needsUpdate = true;
  }

  // ---- GNSS/VIO trail
  const TRAIL = 320;
  const trailPos = new Float32Array(TRAIL * 3);
  const trailCol = new Float32Array(TRAIL * 3);
  for (let i = 0; i < TRAIL; i++) { const k = (i / (TRAIL - 1)) ** 1.5; trailCol.set([k, 0.42 * k, 0.1 * k], i * 3); }
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  trail.frustumCulled = false;
  scene.add(trail);

  // ---- state
  const state = { gait: GAITS[initialGait] ? initialGait : 'trot', lidar: true, trail: true };
  const cur = { ...GAITS[state.gait] };
  let u = 0.3, phase = 0, simT = 0, trailClock = 0, readClock = 0;

  // ---- camera orbit (drag); auto-orbits when idle
  let azim = 0.9, polar = 1.05, lastInteract = -1e9, drag = null;
  const camTarget = new THREE.Vector3();
  canvas.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, mouse: e.pointerType === 'mouse' };
    canvas.setPointerCapture(e.pointerId);
    stage.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    azim -= (e.clientX - drag.x) * 0.008;
    if (drag.mouse) polar = THREE.MathUtils.clamp(polar - (e.clientY - drag.y) * 0.005, 0.45, 1.4);
    drag.x = e.clientX; drag.y = e.clientY;
    lastInteract = performance.now();
    if (reduceMotion) render();
  });
  const endDrag = () => { drag = null; stage.classList.remove('dragging'); lastInteract = performance.now(); };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // ---- controls
  const sync = () => {
    controls.querySelectorAll('[data-gait]').forEach(b => {
      const on = b.dataset.gait === state.gait;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    controls.querySelectorAll('[data-toggle]').forEach(b => b.setAttribute('aria-pressed', String(state[b.dataset.toggle])));
    cloud.visible = beams.visible = state.lidar;
    trail.visible = pathLine.visible = state.trail;
  };
  controls.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.gait) state.gait = b.dataset.gait;
    if (b.dataset.toggle) state[b.dataset.toggle] = !state[b.dataset.toggle];
    sync();
    if (reduceMotion) { step(0, true); render(); }
  });
  sync();

  // ---- resize
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 1 ? 55 : 40;
    camera.updateProjectionMatrix();
    render();
  }

  // ---- simulation step
  const smooth = s => s * s * (3 - 2 * s);
  function step(dt, snap = false) {
    simT += dt;
    const g = GAITS[state.gait];
    const kk = snap ? 1 : 1 - Math.exp(-dt * 2.5);
    cur.v += (g.v - cur.v) * kk;
    cur.f += (g.f - cur.f) * kk;
    cur.duty += (g.duty - cur.duty) * kk;
    cur.lift += (g.lift - cur.lift) * kk;
    phase += cur.f * dt;

    // advance along the figure-8
    const [dxu, dzu] = [R * Math.cos(u), R * Math.cos(2 * u)];
    u += (cur.v * dt) / Math.max(Math.hypot(dxu, dzu), 1e-3);
    const [px, pz] = pathAt(u);
    robot.position.set(px, 0, pz);
    robot.rotation.y = Math.atan2(-R * Math.cos(2 * u), R * Math.cos(u));

    // body motion
    const vn = cur.v / GAITS.trot.v;
    const bodyY = 0.335 + 0.008 * vn * Math.cos(4 * Math.PI * phase) + 0.005 * Math.sin(simT * 1.7) * (1 - vn);
    body.position.y = bodyY;
    body.rotation.z = 0.025 * vn * Math.sin(2 * Math.PI * phase);
    body.rotation.x = 0.02 * vn * Math.sin(2 * Math.PI * phase + 1);

    // feet
    const S = cur.duty < 0.999 ? (cur.v * cur.duty) / cur.f : 0;
    const fk = snap ? 1 : 1 - Math.exp(-dt * 18);
    legs.forEach((leg, i) => {
      const p = (((phase + g.off[i]) % 1) + 1) % 1;
      let x, lift = 0;
      if (p < cur.duty || cur.duty >= 0.999) { x = S * (0.5 - p / Math.max(cur.duty, 1e-3)); }
      else { const s = (p - cur.duty) / (1 - cur.duty); x = S * (-0.5 + smooth(s)); lift = cur.lift * Math.sin(Math.PI * s); }
      const ty = -bodyY + 0.01 + FOOT + lift;
      leg.foot.x += (x - leg.foot.x) * fk;
      leg.foot.y += (ty - leg.foot.y) * fk;
      legIK(leg, leg.foot.x, leg.foot.y, 0);
    });

    // camera
    if (!drag && performance.now() - lastInteract > 2500 && !reduceMotion) azim += dt * 0.12;
    camTarget.lerp(new THREE.Vector3(px * 0.55, 0.2, pz * 0.55), snap ? 1 : 1 - Math.exp(-dt * 1.5));

    // sensors
    spinner.rotation.y += dt * 12;
    if (state.lidar && dt > 0) {
      const next = sweep + dt * Math.PI * 2 * 1.4;
      scan(sweep + robot.rotation.y, next + robot.rotation.y, simT, true);
      sweep = next % (Math.PI * 2);
    }
    trailClock += dt;
    if (trailClock > 0.04) {
      trailClock = 0;
      trailPos.copyWithin(0, 3);
      trailPos.set([px, 0.012, pz], (TRAIL - 1) * 3);
      trailGeo.attributes.position.needsUpdate = true;
    }

    readClock += dt;
    if (readout && (readClock > 0.12 || dt === 0)) {
      readClock = 0;
      const fl = legs[0];
      const psi = ((robot.rotation.y * 180) / Math.PI + 360) % 360;
      readout.innerHTML =
        `<div><span>GAIT</span><b>${state.gait.toUpperCase()}</b> · ${cur.v.toFixed(2)} m/s</div>` +
        `<div><span>POSE</span><b>x ${px.toFixed(2)} · y ${(-pz).toFixed(2)} · ψ ${psi.toFixed(0)}°</b></div>` +
        `<div class="x"><span>FL LEG</span><b>hip ${deg(fl.a)}° · knee ${deg(fl.b)}°</b></div>` +
        `<div class="x"><span>LIDAR</span><b>${state.lidar ? cCount.toLocaleString() + ' pts' : 'OFF'}</b></div>`;
    }
  }

  const camPos = new THREE.Vector3();
  function render() {
    const dist = camera.aspect < 1 ? 3.7 : 3.5;
    camPos.setFromSphericalCoords(dist, polar, azim).add(camTarget);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    fadeCloud(simT);
    renderer.render(scene, camera);
  }

  // Pre-warm: start mid-stride with a populated point cloud and trail.
  step(0, true);
  const [sx, sz] = pathAt(u);
  for (let i = 0; i < TRAIL; i++) trailPos.set([sx, 0.012, sz], i * 3);
  for (let i = 0; i < 90; i++) step(1 / 60);
  if (reduceMotion) scan(0, Math.PI * 2, simT, false);
  new ResizeObserver(resize).observe(stage);
  resize();
  stage.classList.add('live');

  if (!reduceMotion) runLoop(stage, dt => { step(dt); render(); });
}
