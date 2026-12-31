/* 3D background pieces, drawn like ink on paper:
   - the hero robot arm, which reaches for the cursor;
   - a quadruped made of LiDAR-style dots, trotting behind the Projects heading.
   js/main.js imports this module on demand, and only when WebGL is available.
   Everything is procedural (no model files), so the only download is three.js. */
import * as THREE from './vendor/three.module.min.js';

const INK = 0x111214, PAPER = 0xfafaf8, ORANGE = 0xff5a1f;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isSmall = () => innerWidth < 760 || matchMedia('(pointer: coarse)').matches;
const deg = r => (r * 180 / Math.PI).toFixed(1);

/* ---------------------------------------------------------------- helpers */
function makeRenderer(canvas) {
  const small = isSmall();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 2));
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

/* Soft round sprite for points. */
function dotTexture(size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/* Line-art materials: paper-coloured solids hide the lines behind them (hidden-line drawing). */
const mats = {
  fill: new THREE.MeshBasicMaterial({ color: PAPER, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
  joint: new THREE.MeshBasicMaterial({ color: ORANGE, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
  edge: new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.9 }),
};
function part(geometry, fill = mats.fill) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geometry, fill));
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 20), mats.edge));
  return g;
}
/* Rotate a (y-axis) cylinder geometry so its axis lies along 'x' or 'z'. */
function cylAlong(geometry, axis) {
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  else geometry.rotateZ(Math.PI / 2);
  return geometry;
}

/* =========================================================================
   HERO: 4-DOF robot arm (base yaw + shoulder, elbow, wrist) that reaches
   for the cursor, solved analytically each frame.
   `anchor()` returns where the base stands and how tall the arm should look,
   in hero pixels: { x, y, h }.
   ========================================================================= */
export function initHeroArm({ hero, anchor, readout, onReady }) {
  const canvas = document.createElement('canvas');
  canvas.id = 'arm-3d';
  canvas.setAttribute('aria-hidden', 'true');
  hero.prepend(canvas);

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 3.4, 13);
  camera.lookAt(0, 2.7, 0);

  // Arm, in "arm units"; the whole group is scaled to fit the hero.
  const L = [1.25, 1.05, 0.5];
  const H0 = 0.6; // shoulder height
  const arm = new THREE.Group();
  scene.add(arm);

  const base = part(new THREE.CylinderGeometry(0.42, 0.52, 0.22, 12));
  base.position.y = 0.11;
  arm.add(base);
  const yaw = new THREE.Group();
  yaw.position.y = 0.22;
  arm.add(yaw);
  const turret = part(new THREE.CylinderGeometry(0.28, 0.34, H0 - 0.22, 12));
  turret.position.y = (H0 - 0.22) / 2;
  yaw.add(turret);

  const link = (len, t) => { const g = part(new THREE.BoxGeometry(len, t, t * 0.9)); g.position.x = len / 2; return g; };
  const motor = (r, w) => part(cylAlong(new THREE.CylinderGeometry(r, r, w, 14), 'z'), mats.joint);
  const j1 = new THREE.Group(); j1.position.y = H0 - 0.22; yaw.add(j1);
  j1.add(motor(0.2, 0.44), link(L[0], 0.24));
  const j2 = new THREE.Group(); j2.position.x = L[0]; j1.add(j2);
  j2.add(motor(0.16, 0.36), link(L[1], 0.19));
  const j3 = new THREE.Group(); j3.position.x = L[1]; j2.add(j3);
  j3.add(motor(0.12, 0.3), link(L[2], 0.14));
  const tool = new THREE.Group(); tool.position.x = L[2]; j3.add(tool);
  for (const s of [-1, 1]) {
    const f = part(new THREE.BoxGeometry(0.2, 0.035, 0.08));
    f.position.set(0.1, s * 0.07, 0);
    tool.add(f);
  }
  const tip = new THREE.Object3D();
  tip.position.x = 0.14;
  tool.add(tip);

  // Target reticle (follows the smoothed target).
  const reticle = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.15, 40),
    new THREE.MeshBasicMaterial({ color: ORANGE, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
  arm.add(reticle);

  // Fading orange trail behind the tool tip (RGBA vertex colours).
  const TRAIL = 90;
  const trailPos = new Float32Array(TRAIL * 3);
  const trailCol = new Float32Array(TRAIL * 4);
  for (let i = 0; i < TRAIL; i++) trailCol.set([1, 0.353, 0.122, ((i / (TRAIL - 1)) ** 2) * 0.9], i * 4);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 4));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  trail.frustumCulled = false;
  scene.add(trail);

  // ---- layout: stand the base at the anchor and size the arm to it
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const reachPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const upright = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let W = 0, H = 0, scale = 1, lastKey = '', reseed = true;
  const toPlane = (px, py, plane, out) => {
    ndc.set((px / W) * 2 - 1, -(py / H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(plane, out);
  };
  function layout() {
    const w = hero.clientWidth, h = hero.clientHeight;
    if (!w || !h) return; // hidden: nothing to lay out
    const a = anchor ? anchor() : { x: w * 0.545, y: h * 0.985, h: h * Math.min(0.5, (w / h) * 0.38) };
    const key = `${w}x${h}@${Math.round(a.x)},${Math.round(a.y)},${Math.round(a.h)}`;
    if (key === lastKey) return;
    lastKey = key;
    W = w; H = h;
    renderer.setSize(W, H, false); // this clears the canvas, so redraw below
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    // A base high on the screen is above the horizon and can't land on the ground
    // plane, so `float` anchors stand on an upright plane facing the camera instead.
    const placed = a.float ? toPlane(a.x, a.y, upright, arm.position)
                           : toPlane(a.x, Math.max(a.y, H * 0.6), ground, arm.position);
    if (!placed) arm.position.set(0, 0, 0);
    const d = camera.position.distanceTo(arm.position);
    const visH = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    scale = ((a.h / H) * visH) / (L[0] + L[1] + L[2] + H0);
    arm.scale.setScalar(scale);
    reachPlane.constant = -(arm.position.z + 0.5 * scale);
    reseed = true; // the arm moved: restart the trail at the new tool position
    renderer.render(scene, camera);
  }
  new ResizeObserver(layout).observe(hero);
  // The anchor can move without the hero resizing (e.g. when web fonts swap in).
  if (document.fonts) document.fonts.ready.then(layout);
  layout();

  // ---- input
  const target = new THREE.Vector3(0.3, 1.6, 0.8);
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
    if (frame % 60 === 0) layout(); // cheap: returns early unless the anchor moved
    if (performance.now() - lastMove > 4000) {
      // idle: sway in front of the base, inside its own column
      goal.set(0.3 + Math.sin(t * 0.5) * 0.9, H0 + 1.0 + Math.sin(t * 0.9) * 0.45, 0.8 + Math.sin(t * 0.37) * 0.45);
    }
    target.lerp(goal, 1 - Math.exp(-dt * 5));
    solve(target);
    reticle.position.copy(target);
    reticle.quaternion.copy(camera.quaternion);

    tip.getWorldPosition(tipWorld);
    if (reseed) { reseed = false; for (let i = 0; i < TRAIL; i++) trailPos.set([tipWorld.x, tipWorld.y, tipWorld.z], i * 3); }
    trailPos.copyWithin(0, 3);
    trailPos.set([tipWorld.x, tipWorld.y, tipWorld.z], (TRAIL - 1) * 3);
    trailGeo.attributes.position.needsUpdate = true;

    if (readout && frame % 6 === 1) {
      readout.innerHTML = '// ik: analytic 4-DOF<br>' +
        `// θ1 ${deg(q[0])}°  θ2 ${deg(q[1])}°  θ3 ${deg(q[2])}°  θ4 ${deg(q[3])}°`;
    }
    renderer.render(scene, camera);
  }

  step(0); // first frame (also seeds the trail at the tool tip)
  hero.classList.add('three');
  if (onReady) onReady();
  runLoop(hero, step);
}

/* =========================================================================
   POINT-CLOUD QUADRUPED: a 12-DOF quadruped rendered as LiDAR-style dots,
   trotting in place, with a radar-like sweep on the dotted ground rings.
   ========================================================================= */

/* Random points on the surface of primitive shapes, in the shape's local frame.
   Tall parts get y quantised into thin bands so they read like LiDAR scan lines. */
const BAND = 0.011;
const band = y => Math.round(y / BAND) * BAND;
function sampleBox(w, h, d, density, out) {
  const A = [w * h, w * h, w * d, w * d, h * d, h * d];
  const total = A.reduce((a, b) => a + b, 0);
  const n = Math.max(12, Math.round(total * density));
  for (let i = 0; i < n; i++) {
    let r = Math.random() * total, f = 0;
    while (f < 5 && r > A[f]) r -= A[f++];
    const u = Math.random() - 0.5, v = Math.random() - 0.5;
    let x, y, z;
    if (f < 2) { x = u * w; y = v * h; z = (f ? -0.5 : 0.5) * d; }
    else if (f < 4) { x = u * w; y = (f === 3 ? -0.5 : 0.5) * h; z = v * d; }
    else { x = (f === 5 ? -0.5 : 0.5) * w; y = u * h; z = v * d; }
    out.push(x, h > 0.1 ? band(y) : y, z);
  }
}
function sampleCylinder(r, h, density, axis, out) {
  const side = 2 * Math.PI * r * h, cap = Math.PI * r * r, total = side + 2 * cap;
  const n = Math.max(10, Math.round(total * density));
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    let x, y, z;
    if (Math.random() * total < side) { x = Math.cos(a) * r; z = Math.sin(a) * r; y = (Math.random() - 0.5) * h; }
    else { const rr = Math.sqrt(Math.random()) * r; x = Math.cos(a) * rr; z = Math.sin(a) * rr; y = (Math.random() < 0.5 ? -0.5 : 0.5) * h; }
    if (axis === 'x') out.push(y, x, z);
    else if (axis === 'z') out.push(x, z, y);
    else out.push(x, y, z);
  }
}
function sampleSphere(r, density, out) {
  const n = Math.max(8, Math.round(4 * Math.PI * r * r * density));
  for (let i = 0; i < n; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    out.push(Math.cos(a) * s * r, u * r, Math.sin(a) * s * r);
  }
}

export function initPointDog({ stage, canvas }) {
  const small = isSmall();
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  const tex = dotTexture();
  const DENSITY = small ? 2600 : 4600; // dots per square metre of surface
  const inkMat = new THREE.PointsMaterial({ size: small ? 1.9 : 2.1, sizeAttenuation: false, map: tex, color: INK, transparent: true, opacity: 0.6, depthWrite: false });
  const jointMat = new THREE.PointsMaterial({ size: small ? 2.3 : 2.6, sizeAttenuation: false, map: tex, color: ORANGE, transparent: true, opacity: 0.85, depthWrite: false });
  let dots = 0;
  const cloud = (fill, mat) => {
    const pts = [];
    fill(pts);
    dots += pts.length / 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return new THREE.Points(g, mat);
  };

  // ---- robot (same rig as a 12-DOF quadruped: hip abduction, hip pitch, knee)
  const L1 = 0.24, L2 = 0.24, FOOT = 0.022;
  const robot = new THREE.Group();
  scene.add(robot);
  const body = new THREE.Group();
  robot.add(body);
  body.add(cloud(p => sampleBox(0.62, 0.12, 0.24, DENSITY, p), inkMat));
  const deck = cloud(p => sampleBox(0.4, 0.025, 0.16, DENSITY * 0.6, p), inkMat);
  deck.position.y = 0.072;
  body.add(deck);
  const head = cloud(p => sampleBox(0.05, 0.07, 0.17, DENSITY, p), inkMat);
  head.position.set(0.325, 0.005, 0);
  body.add(head);
  const puck = cloud(p => sampleCylinder(0.05, 0.05, DENSITY * 1.4, 'y', p), jointMat);
  puck.position.set(0.14, 0.11, 0);
  body.add(puck);

  // Legs: FL, FR, RL, RR. Body frame: +x forward, +y up, -z left.
  const legs = [[1, -1], [1, 1], [-1, -1], [-1, 1]].map(([fx, s]) => {
    const hip = new THREE.Group();
    hip.position.set(fx * 0.25, -0.01, s * 0.1);
    body.add(hip);
    hip.add(cloud(p => sampleCylinder(0.042, 0.09, DENSITY * 0.8, 'x', p), inkMat));
    const thigh = new THREE.Group();
    thigh.position.z = s * 0.075;
    hip.add(thigh);
    thigh.add(cloud(p => sampleCylinder(0.045, 0.05, DENSITY * 0.75, 'z', p), jointMat));
    const tl = cloud(p => sampleBox(0.05, L1, 0.04, DENSITY * 1.3, p), inkMat);
    tl.position.y = -L1 / 2;
    thigh.add(tl);
    const knee = new THREE.Group();
    knee.position.y = -L1;
    thigh.add(knee);
    knee.add(cloud(p => sampleCylinder(0.03, 0.045, DENSITY, 'z', p), jointMat));
    const cl = cloud(p => sampleBox(0.03, L2, 0.03, DENSITY * 1.3, p), inkMat);
    cl.position.y = -L2 / 2;
    knee.add(cl);
    const foot = cloud(p => sampleSphere(FOOT, DENSITY * 1.5, p), jointMat);
    foot.position.y = -L2;
    knee.add(foot);
    return { hip, thigh, knee };
  });

  // 2-link leg IK in the hip frame. The knee bends backward (like most quadrupeds).
  function legIK(leg, fx, fy) {
    const d = Math.min(Math.hypot(fx, fy), L1 + L2 - 1e-4);
    const b = Math.acos(THREE.MathUtils.clamp((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1));
    leg.thigh.rotation.z = Math.atan2(fx, -fy) - Math.atan2(L2 * Math.sin(b), L1 + L2 * Math.cos(b));
    leg.knee.rotation.z = b;
  }

  // ---- dotted ground rings with a radar-style sweep
  const ring = [], ringAng = [];
  for (let r = 0.36; r <= 1.5; r += 0.095) {
    const n = Math.round((2 * Math.PI * r) / (small ? 0.04 : 0.026));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      ring.push(Math.cos(a) * r, 0, -Math.sin(a) * r);
      ringAng.push(a);
    }
  }
  const NR = ringAng.length;
  const ringCol = new Float32Array(NR * 4);
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3));
  ringGeo.setAttribute('color', new THREE.BufferAttribute(ringCol, 4));
  const ringPts = new THREE.Points(ringGeo, new THREE.PointsMaterial({
    size: small ? 1.7 : 1.9, sizeAttenuation: false, map: tex, vertexColors: true, transparent: true, depthWrite: false,
  }));
  scene.add(ringPts);
  const inkC = new THREE.Color(INK), orangeC = new THREE.Color(ORANGE);
  function sweepRings(sweep) {
    for (let i = 0; i < NR; i++) {
      let behind = (sweep - ringAng[i]) % (Math.PI * 2);
      if (behind < 0) behind += Math.PI * 2;
      const k = Math.exp(-behind * 2.2); // 1 at the sweep head, fading behind it
      const c = k > 0.55 ? orangeC : inkC;
      ringCol[i * 4] = c.r; ringCol[i * 4 + 1] = c.g; ringCol[i * 4 + 2] = c.b;
      ringCol[i * 4 + 3] = 0.16 + 0.7 * k;
    }
    ringGeo.attributes.color.needsUpdate = true;
  }

  // ---- trot in place (feet slide back in stance, as on a treadmill)
  const GAIT = { f: 1.6, duty: 0.5, off: [0, 0.5, 0.5, 0], stride: 0.11, lift: 0.06 };
  const smooth = s => s * s * (3 - 2 * s);
  let phase = 0.3, azim = 0.75, sweep = 0;
  function pose(dt) {
    phase += GAIT.f * dt;
    const bodyY = 0.335 + 0.009 * Math.cos(4 * Math.PI * phase);
    body.position.y = bodyY;
    body.rotation.z = 0.025 * Math.sin(2 * Math.PI * phase);
    body.rotation.x = 0.02 * Math.sin(2 * Math.PI * phase + 1);
    legs.forEach((leg, i) => {
      const p = (((phase + GAIT.off[i]) % 1) + 1) % 1;
      let x, lift = 0;
      if (p < GAIT.duty) x = GAIT.stride * (0.5 - p / GAIT.duty);
      else { const s = (p - GAIT.duty) / (1 - GAIT.duty); x = GAIT.stride * (-0.5 + smooth(s)); lift = GAIT.lift * Math.sin(Math.PI * s); }
      legIK(leg, x, -bodyY + 0.01 + FOOT + lift);
    });
    sweep = (sweep + dt * 1.6) % (Math.PI * 2);
    sweepRings(sweep);
    azim += dt * 0.16;
  }

  const camTarget = new THREE.Vector3(0, 0.2, 0);
  const camPos = new THREE.Vector3();
  function render() {
    camPos.setFromSphericalCoords(camera.aspect > 1.5 ? 1.9 : 2.25, 1.15, azim).add(camTarget);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    renderer.render(scene, camera);
  }

  let sw = 0, sh = 0;
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h || (w === sw && h === sh)) return;
    sw = w; sh = h;
    renderer.setSize(w, h, false); // this clears the canvas, so redraw below
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }

  pose(0);
  new ResizeObserver(resize).observe(stage);
  resize();
  stage.classList.add('live');
  stage.dataset.dots = String(dots + NR);
  if (!reduceMotion) runLoop(stage, dt => { pose(dt); render(); });
}
