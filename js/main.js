/* Portfolio interactions. Each feature is isolated so one failing never blocks the others. */
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bootShown = !document.documentElement.classList.contains('skip-boot');
const safe = (name, fn) => { try { fn(); } catch (e) { console.warn(name, e); } };
// The 3D scenes live in an ES module that's only fetched when it's needed.
const scenesURL = new URL('three-scenes.js', document.currentScript.src).href;
let scenesPromise = null;
const loadScenes = () => (scenesPromise = scenesPromise || import(scenesURL));
const hasWebGL = (() => {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }
  catch (e) { return false; }
})();
const arm2d = { stop() {} }; // set by the 2D arm below; the 3D arm calls it once it's ready

/* ---------- Footer year ---------- */
safe('year', () => { document.getElementById('yr').textContent = new Date().getFullYear(); });

/* ---------- Boot screen: CSS runs it; a click skips it ---------- */
safe('boot', () => {
  const boot = document.getElementById('boot');
  boot.addEventListener('click', () => boot.classList.add('done'));
});

/* ---------- Nav: scrolled state, mobile menu, active section ---------- */
safe('nav', () => {
  const nav = document.getElementById('nav');
  const toggle = document.getElementById('nav-toggle');
  const links = document.getElementById('nav-links');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 20);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  toggle.addEventListener('click', () => {
    const open = links.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  // Tapping anywhere outside the open menu closes it.
  document.addEventListener('click', e => {
    if (links.classList.contains('open') && !links.contains(e.target) && !toggle.contains(e.target)) {
      links.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    }
  });
  links.querySelectorAll('a').forEach(a =>
    a.addEventListener('click', () => {
      links.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    })
  );

  const map = {};
  links.querySelectorAll('a').forEach(a => (map[a.getAttribute('href').slice(1)] = a));
  const obs = new IntersectionObserver(
    entries => entries.forEach(e => {
      if (!e.isIntersecting) return;
      Object.values(map).forEach(a => a.classList.remove('active'));
      if (map[e.target.id]) map[e.target.id].classList.add('active');
    }),
    { rootMargin: '-45% 0px -50% 0px' }
  );
  document.querySelectorAll('section[id]').forEach(s => obs.observe(s));
});

/* ---------- Reveal on scroll ---------- */
safe('reveal', () => {
  const els = document.querySelectorAll('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) return els.forEach(el => el.classList.add('in'));
  const obs = new IntersectionObserver(
    entries => entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); obs.unobserve(e.target); }
    }),
    { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
  );
  els.forEach(el => obs.observe(el));
});

/* ---------- Hero: detection boxes "lock on" to the photo ---------- */
safe('detect', () => {
  const start = reduceMotion ? 0 : bootShown ? 1700 : 500;
  document.querySelectorAll('.bbox').forEach((b, i) =>
    setTimeout(() => b.classList.add('on'), start + i * 450)
  );
});

/* ---------- Typing role line ---------- */
safe('typer', () => {
  const el = document.getElementById('typer');
  if (reduceMotion) return;
  const roles = [
    'Graduate Engineer Trainee — Advanced Robotics',
    'Quadruped navigation · VIO · GPS/GNSS',
    'Legged robots · Embedded control · ROS2',
  ];
  let r = 0, c = roles[0].length, deleting = true;
  const tick = () => {
    const word = roles[r];
    if (deleting) {
      c--;
      if (c <= 0) { deleting = false; r = (r + 1) % roles.length; }
    } else {
      c++;
      if (c >= roles[r].length) { deleting = true; el.textContent = roles[r]; return setTimeout(tick, 2600); }
    }
    el.textContent = (deleting ? word : roles[r]).slice(0, Math.max(c, 0));
    setTimeout(tick, deleting ? 22 : 45);
  };
  setTimeout(tick, bootShown ? 4200 : 3000);
});

/* ---------- Project filters ---------- */
safe('filters', () => {
  const buttons = document.querySelectorAll('#filters button');
  const cards = document.querySelectorAll('.project-card, .mini');
  const more = document.getElementById('more-builds');
  buttons.forEach(b => b.addEventListener('click', () => {
    buttons.forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    const f = b.dataset.f;
    cards.forEach(card => {
      const show = f === 'all' || card.dataset.cat.split(' ').includes(f);
      card.classList.toggle('hide', !show);
      if (show) card.classList.add('in');
    });
    if (more) {
      more.classList.toggle('hide', !more.querySelector('.mini:not(.hide)'));
      more.classList.add('in');
    }
  }));
});

/* ---------- Lightbox ---------- */
safe('lightbox', () => {
  const lb = document.getElementById('lightbox');
  const img = lb.querySelector('img');
  const cap = lb.querySelector('.cap');
  let last = null;
  const open = src => {
    last = document.activeElement;
    img.src = src.currentSrc || src.src;
    img.alt = src.alt;
    cap.textContent = src.alt;
    lb.classList.add('open');
    lb.querySelector('button').focus();
  };
  const close = () => { lb.classList.remove('open'); if (last) last.focus(); };
  document.querySelectorAll('img[data-lb]').forEach(el => {
    el.tabIndex = 0;
    el.addEventListener('click', () => open(el));
    el.addEventListener('keydown', e => { if (e.key === 'Enter') open(el); });
  });
  lb.addEventListener('click', close);
  addEventListener('keydown', e => { if (e.key === 'Escape' && lb.classList.contains('open')) close(); });
});

/* ---------- Hero: 3-link robot arm solved with FABRIK, tracking the cursor ---------- */
safe('arm', () => {
  const canvas = document.getElementById('arm-canvas');
  const hero = canvas.parentElement;
  const readout = document.getElementById('ik-readout');
  const ctx = canvas.getContext('2d');
  const CYAN = '0,229,255', ORANGE = '255,107,26';

  let W, H, dpr, base, lens, joints, target, goal, mouseActive = false, lastMove = 0, visible = true, stopped = false;
  arm2d.stop = () => { stopped = true; };

  function layout() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = hero.clientWidth; H = hero.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const mobile = W < 980;
    base = { x: mobile ? W * 0.85 : W * 0.56, y: H };
    const reach = Math.min(H * (mobile ? 0.5 : 0.62), W * 0.55);
    lens = [reach * 0.42, reach * 0.36, reach * 0.22];
    joints = [{ ...base }];
    let a = -Math.PI / 2;
    lens.forEach((l, i) => {
      a += i === 0 ? 0 : 0.6;
      const p = joints[i];
      joints.push({ x: p.x + Math.cos(a) * l, y: p.y + Math.sin(a) * l });
    });
    target = target || { x: base.x - reach * 0.5, y: H * 0.4 };
    goal = goal || { ...target };
  }

  function fabrik(t) {
    const n = joints.length;
    const total = lens.reduce((a, b) => a + b, 0);
    const d = Math.hypot(t.x - base.x, t.y - base.y);
    if (d >= total) {
      for (let i = 0; i < n - 1; i++) {
        const r = Math.hypot(t.x - joints[i].x, t.y - joints[i].y);
        const k = lens[i] / r;
        joints[i + 1] = { x: (1 - k) * joints[i].x + k * t.x, y: (1 - k) * joints[i].y + k * t.y };
      }
      return;
    }
    for (let iter = 0; iter < 10; iter++) {
      joints[n - 1] = { ...t };
      for (let i = n - 2; i >= 0; i--) {
        const r = Math.hypot(joints[i + 1].x - joints[i].x, joints[i + 1].y - joints[i].y) || 1e-6;
        const k = lens[i] / r;
        joints[i] = { x: (1 - k) * joints[i + 1].x + k * joints[i].x, y: (1 - k) * joints[i + 1].y + k * joints[i].y };
      }
      joints[0] = { ...base };
      for (let i = 0; i < n - 1; i++) {
        const r = Math.hypot(joints[i + 1].x - joints[i].x, joints[i + 1].y - joints[i].y) || 1e-6;
        const k = lens[i] / r;
        joints[i + 1] = { x: (1 - k) * joints[i].x + k * joints[i + 1].x, y: (1 - k) * joints[i].y + k * joints[i + 1].y };
      }
      if (Math.hypot(joints[n - 1].x - t.x, joints[n - 1].y - t.y) < 0.5) break;
    }
  }

  function draw(time) {
    ctx.clearRect(0, 0, W, H);

    // reach envelope
    const total = lens.reduce((a, b) => a + b, 0);
    ctx.strokeStyle = `rgba(${CYAN},0.08)`;
    ctx.setLineDash([4, 8]);
    ctx.beginPath(); ctx.arc(base.x, base.y, total, Math.PI, 2 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(base.x, base.y, total * 0.55, Math.PI, 2 * Math.PI); ctx.stroke();
    ctx.setLineDash([]);

    // target crosshair + dashed line from end-effector
    const ee = joints[joints.length - 1];
    ctx.strokeStyle = `rgba(${ORANGE},0.55)`;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(ee.x, ee.y); ctx.lineTo(target.x, target.y); ctx.stroke();
    ctx.setLineDash([]);
    const s = 9 + Math.sin(time / 300) * 2;
    ctx.beginPath();
    ctx.arc(target.x, target.y, s, 0, Math.PI * 2);
    ctx.moveTo(target.x - s - 6, target.y); ctx.lineTo(target.x - s + 3, target.y);
    ctx.moveTo(target.x + s - 3, target.y); ctx.lineTo(target.x + s + 6, target.y);
    ctx.moveTo(target.x, target.y - s - 6); ctx.lineTo(target.x, target.y - s + 3);
    ctx.moveTo(target.x, target.y + s - 3); ctx.lineTo(target.x, target.y + s + 6);
    ctx.stroke();

    // base pedestal
    ctx.fillStyle = `rgba(${CYAN},0.06)`;
    ctx.strokeStyle = `rgba(${CYAN},0.35)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(base.x - 60, H); ctx.lineTo(base.x - 38, H - 34); ctx.lineTo(base.x + 38, H - 34); ctx.lineTo(base.x + 60, H);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    // links: thick body, then centerline
    const widths = [26, 20, 14];
    for (let i = 0; i < joints.length - 1; i++) {
      const a = joints[i], b = joints[i + 1];
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(${CYAN},0.30)`;
      ctx.lineWidth = widths[i] + 2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = 'rgba(8,14,22,0.92)';
      ctx.lineWidth = widths[i];
      ctx.stroke();
      ctx.strokeStyle = `rgba(${CYAN},0.22)`;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // joints
    joints.slice(0, -1).forEach((j, i) => {
      const r = [17, 13, 10][i];
      ctx.fillStyle = 'rgba(8,14,22,1)';
      ctx.strokeStyle = `rgba(${CYAN},0.6)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(j.x, j.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = `rgba(${ORANGE},0.85)`;
      ctx.beginPath(); ctx.arc(j.x, j.y, r * 0.32, 0, Math.PI * 2); ctx.fill();
    });

    // gripper
    const p = joints[joints.length - 2];
    const ang = Math.atan2(ee.y - p.y, ee.x - p.x);
    const open = 0.45 + Math.sin(time / 500) * 0.12;
    ctx.strokeStyle = `rgba(${CYAN},0.7)`;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    [-1, 1].forEach(sd => {
      const a1 = ang + sd * open;
      const m = { x: ee.x + Math.cos(a1) * 14, y: ee.y + Math.sin(a1) * 14 };
      ctx.beginPath(); ctx.moveTo(ee.x, ee.y); ctx.lineTo(m.x, m.y);
      ctx.lineTo(m.x + Math.cos(ang) * 12, m.y + Math.sin(ang) * 12); ctx.stroke();
    });
    ctx.fillStyle = `rgba(${CYAN},0.9)`;
    ctx.beginPath(); ctx.arc(ee.x, ee.y, 4, 0, Math.PI * 2); ctx.fill();

    // readout: relative joint angles
    if (readout) {
      const abs = [];
      for (let i = 0; i < joints.length - 1; i++)
        abs.push(Math.atan2(joints[i + 1].y - joints[i].y, joints[i + 1].x - joints[i].x));
      const rel = abs.map((a, i) => {
        let v = i === 0 ? -(a + Math.PI / 2) : -(a - abs[i - 1]);
        v = Math.atan2(Math.sin(v), Math.cos(v));
        return (v * 180 / Math.PI).toFixed(1).padStart(6, ' ');
      });
      readout.innerHTML =
        `IK SOLVER · FABRIK · ${mouseActive ? 'TRACKING' : 'IDLE'}<br>` +
        `θ1 <b>${rel[0]}°</b> θ2 <b>${rel[1]}°</b> θ3 <b>${rel[2]}°</b><br>` +
        `TARGET <b>(${Math.round(target.x - base.x)}, ${Math.round(base.y - target.y)}) px</b>`;
    }
  }

  function frame(time) {
    if (stopped) return;
    if (visible) {
      if (!mouseActive || time - lastMove > 4000) {
        mouseActive = false;
        const t = time / 1000;
        const total = lens.reduce((a, b) => a + b, 0);
        goal = {
          x: base.x + Math.sin(t * 0.5) * total * 0.7,
          y: base.y - total * 0.62 + Math.sin(t * 0.9) * total * 0.22,
        };
      }
      target.x += (goal.x - target.x) * 0.08;
      target.y += (goal.y - target.y) * 0.08;
      fabrik(target);
      draw(time);
    }
    requestAnimationFrame(frame);
  }

  hero.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect();
    goal = { x: e.clientX - r.left, y: e.clientY - r.top };
    mouseActive = true;
    lastMove = performance.now();
  });
  hero.addEventListener('pointerleave', () => { lastMove = 0; });
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(hero);
  addEventListener('resize', () => { target = null; goal = null; layout(); });

  layout();
  if (reduceMotion) { fabrik(target); draw(0); }
  else requestAnimationFrame(frame);
});

/* ---------- 3D: hero arm (desktop) and quadruped twin, from js/three-scenes.js ---------- */
safe('three', () => {
  const stage = document.getElementById('twin-stage');
  const msg = document.getElementById('twin-poster-msg');
  const gait = new URLSearchParams(location.search).get('gait'); // debug: ?gait=walk
  const no3d = text => {
    if (msg) msg.textContent = text;
    if (stage) stage.closest('.twin-frame').classList.add('no3d');
  };
  if (!hasWebGL) return no3d('3D VIEW NEEDS WEBGL · TURN ON HARDWARE ACCELERATION TO RUN THE SIM');

  // Hero arm: desktop/tablet only; phones keep the light 2D arm.
  const hero = document.getElementById('top');
  if (hero && !reduceMotion && innerWidth >= 640) {
    const idle = window.requestIdleCallback || (f => setTimeout(f, 300));
    idle(() => loadScenes()
      .then(m => m.initHeroArm({
        hero,
        readout: document.getElementById('ik-readout'),
        onReady: () => setTimeout(() => arm2d.stop(), 900),
      }))
      .catch(e => console.warn('hero 3D', e)), { timeout: 1500 });
  }

  // Twin: load when the section is about to scroll into view.
  if (stage) {
    const obs = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      obs.disconnect();
      loadScenes()
        .then(m => m.initTwin({
          stage,
          canvas: document.getElementById('twin-canvas'),
          readout: document.getElementById('twin-readout'),
          controls: document.getElementById('twin-controls'),
          initialGait: gait,
        }))
        .catch(e => {
          console.warn('twin 3D', e);
          no3d('THE 3D SIM COULD NOT START ON THIS DEVICE');
        });
    }, { rootMargin: '300px 0px' });
    obs.observe(stage);
  }
});

/* ---------- 3D tilt on cards (mouse/trackpad only) ---------- */
safe('tilt', () => {
  if (reduceMotion || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const MAX = 5;
  document.querySelectorAll('.project-card, .job > .panel, .bento > .b-photo').forEach(el => {
    el.classList.add('tilt');
    let raf = 0;
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.classList.add('tilting');
        el.style.setProperty('--rx', (-y * MAX).toFixed(2) + 'deg');
        el.style.setProperty('--ry', (x * MAX).toFixed(2) + 'deg');
        el.style.setProperty('--gx', ((x + 0.5) * 100).toFixed(1) + '%');
        el.style.setProperty('--gy', ((y + 0.5) * 100).toFixed(1) + '%');
      });
    });
    el.addEventListener('pointerleave', () => {
      cancelAnimationFrame(raf);
      el.classList.remove('tilting');
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    });
  });
});
