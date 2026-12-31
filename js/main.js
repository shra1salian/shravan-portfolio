/* Portfolio interactions. Each feature is isolated so one failing never blocks the others. */
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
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

/* ---------- Nav: scrolled state, mobile menu, active section ---------- */
safe('nav', () => {
  const nav = document.getElementById('nav');
  const toggle = document.getElementById('nav-toggle');
  const links = document.getElementById('nav-links');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 20);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const close = () => { links.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); };
  toggle.addEventListener('click', () => {
    const open = links.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  links.querySelectorAll('a').forEach(a => a.addEventListener('click', close));
  // Tapping anywhere outside the open menu closes it.
  document.addEventListener('click', e => {
    if (links.classList.contains('open') && !links.contains(e.target) && !toggle.contains(e.target)) close();
  });

  const map = {};
  links.querySelectorAll('a[href^="#"]').forEach(a => (map[a.getAttribute('href').slice(1)] = a));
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

/* ---------- Reveal on scroll (also triggers the knockout-box wipes) ---------- */
safe('reveal', () => {
  const els = document.querySelectorAll('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) return els.forEach(el => el.classList.add('in'));
  const obs = new IntersectionObserver(
    entries => entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); obs.unobserve(e.target); }
    }),
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );
  els.forEach(el => obs.observe(el));
});

/* ---------- Typing role line (inside the hero's code block) ---------- */
safe('typer', () => {
  const el = document.getElementById('typer');
  if (reduceMotion) return;
  const roles = [
    'Graduate Engineer Trainee — Advanced Robotics',
    'Quadruped navigation · VIO · GPS/GNSS',
    'Legged robots · Embedded control · ROS2',
  ];
  // Invisible copies of the line with each role, stacked in the same grid cell
  // (see .role-line), keep the line as tall as its longest role.
  const live = el.closest('.rl-live');
  if (live) roles.forEach(role => {
    const g = live.cloneNode(true);
    g.className = 'rl-ghost';
    g.setAttribute('aria-hidden', 'true');
    const t = g.querySelector('#typer');
    t.removeAttribute('id');
    t.textContent = role;
    live.before(g);
  });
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
  setTimeout(tick, 3200);
});

/* ---------- Gentle parallax on large photos (desktop pointers only) ---------- */
safe('parallax', () => {
  if (reduceMotion || !finePointer) return;
  const imgs = [...document.querySelectorAll('.par img')];
  let raf = 0;
  const update = () => {
    raf = 0;
    if (innerWidth < 900) { imgs.forEach(img => (img.style.transform = '')); return; }
    const vh = innerHeight;
    for (const img of imgs) {
      const r = img.parentElement.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) continue;
      const p = (r.top + r.height / 2 - vh / 2) / vh; // -1 … 1 across the viewport
      img.style.transform = `translate3d(0, ${(p * -5).toFixed(2)}%, 0)`;
    }
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  update();
});

/* ---------- Lightbox: images and videos; everything with data-lb inside one [data-gallery]
   element opens as a set you can step through (arrows, ← → keys, swipe) ---------- */
const lightbox = {};
safe('lightbox', () => {
  const lb = document.getElementById('lightbox');
  const img = lb.querySelector('img');
  const vid = lb.querySelector('video');
  const cap = lb.querySelector('.cap');
  const count = lb.querySelector('.lb-count');
  let set = [], idx = 0, last = null;

  const describe = el => {
    const a = el.tagName === 'A';
    const thumb = a ? el.querySelector('img') : el;
    return {
      type: el.dataset.type === 'video' ? 'video' : 'image',
      src: a ? el.getAttribute('href') : (el.dataset.full || el.currentSrc || el.src),
      poster: el.dataset.poster || '',
      cap: el.dataset.cap || (thumb && thumb.alt) || '',
      alt: (thumb && thumb.alt) || el.dataset.cap || '',
    };
  };
  const stopVideo = () => { vid.pause(); vid.removeAttribute('src'); vid.removeAttribute('poster'); vid.load(); };
  const show = i => {
    idx = (i + set.length) % set.length;
    const it = set[idx];
    lb.classList.toggle('is-video', it.type === 'video');
    if (it.type === 'video') {
      img.removeAttribute('src');
      vid.poster = it.poster;
      vid.src = it.src;
      vid.muted = true; // start silent; the controls can unmute
      vid.play().catch(() => {});
    } else {
      stopVideo();
      img.src = it.src;
      img.alt = it.alt;
      const nx = set[(idx + 1) % set.length]; // warm the next image
      if (nx && nx.type === 'image') new Image().src = nx.src;
    }
    cap.textContent = it.cap;
    count.textContent = String(idx + 1).padStart(2, '0') + ' / ' + String(set.length).padStart(2, '0');
  };
  const open = el => {
    const group = el.closest('[data-gallery]');
    const els = group ? [...group.querySelectorAll('[data-lb]')] : [el];
    set = els.map(describe);
    last = document.activeElement;
    lb.classList.toggle('single', set.length < 2);
    lb.classList.add('open');
    document.documentElement.classList.add('lb-lock'); // stop the page scrolling behind the viewer
    document.dispatchEvent(new Event('lightbox:open'));
    show(Math.max(0, els.indexOf(el)));
    lb.querySelector('.lb-close').focus();
  };
  const close = () => {
    lb.classList.remove('open');
    document.documentElement.classList.remove('lb-lock');
    stopVideo();
    if (last) last.focus();
  };
  lightbox.open = open;

  document.querySelectorAll('[data-lb]').forEach(el => {
    if (el.tagName === 'IMG') {
      el.tabIndex = 0;
      el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); open(el); } });
    }
    el.addEventListener('click', e => { e.preventDefault(); open(el); });
  });
  lb.querySelector('.lb-close').addEventListener('click', close);
  lb.querySelector('.lb-prev').addEventListener('click', () => show(idx - 1));
  lb.querySelector('.lb-next').addEventListener('click', () => show(idx + 1));
  // Click the backdrop or the image to close; clicks on the video and buttons don't.
  lb.addEventListener('click', e => { if (e.target === lb || e.target === img || e.target.classList.contains('lb-stage')) close(); });
  addEventListener('keydown', e => {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight' && set.length > 1) show(idx + 1);
    else if (e.key === 'ArrowLeft' && set.length > 1) show(idx - 1);
  });
  // Swipe left/right on touch screens.
  // The viewer has touch-action:pinch-zoom, so one-finger drags always reach us
  // (Safari can't claim them as page scrolls). touchcancel is handled like touchend.
  let x0 = null, y0 = 0, x1 = 0, y1 = 0;
  lb.addEventListener('touchstart', e => {
    // A drag that starts on the video is the user scrubbing its seek bar, not a swipe.
    if (e.touches.length > 1 || e.target.closest('video')) { x0 = null; return; }
    x0 = x1 = e.touches[0].clientX; y0 = y1 = e.touches[0].clientY;
  }, { passive: true });
  lb.addEventListener('touchmove', e => {
    if (x0 === null) return;
    if (e.touches.length > 1) { x0 = null; return; } // pinch-zooming, not swiping
    x1 = e.touches[0].clientX; y1 = e.touches[0].clientY;
  }, { passive: true });
  const endSwipe = () => {
    if (x0 === null || set.length < 2) { x0 = null; return; }
    const dx = x1 - x0, dy = y1 - y0;
    x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) show(idx + (dx < 0 ? 1 : -1));
  };
  lb.addEventListener('touchend', endSwipe, { passive: true });
  lb.addEventListener('touchcancel', endSwipe, { passive: true });
});

/* ---------- Inline project videos: play muted while on screen, pause when off screen.
   Reduced motion or data saver: show the poster with a play button instead. ---------- */
safe('autovid', () => {
  const vids = [...document.querySelectorAll('video.autovid')];
  if (!vids.length) return;
  const saveData = navigator.connection && navigator.connection.saveData;
  const allowed = !reduceMotion && !saveData && 'IntersectionObserver' in window;
  const frameOf = v => v.closest('.vid-frame');
  if (!allowed) { vids.forEach(v => frameOf(v).classList.add('static')); return; }
  let paused = false; // while the lightbox is open
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    const v = e.target;
    v._vis = e.isIntersecting;
    if (e.isIntersecting && !paused) {
      v.play().then(() => frameOf(v).classList.remove('static'))
        .catch(err => { if (err && err.name === 'NotAllowedError') frameOf(v).classList.add('static'); }); // blocked, e.g. iOS Low Power Mode
    } else v.pause();
  }), { threshold: 0.35 });
  vids.forEach(v => io.observe(v));
  document.addEventListener('lightbox:open', () => { paused = true; vids.forEach(v => v.pause()); });
  new MutationObserver(() => {
    if (document.getElementById('lightbox').classList.contains('open')) return;
    paused = false;
    vids.forEach(v => { if (v._vis) v.play().catch(() => {}); });
  }).observe(document.getElementById('lightbox'), { attributes: true, attributeFilter: ['class'] });
});

/* ---------- Hero: light 2D ink arm (phones / no WebGL), FABRIK IK tracking the cursor ---------- */
safe('arm', () => {
  const canvas = document.getElementById('arm-canvas');
  const hero = canvas.parentElement;
  const readout = document.getElementById('ik-readout');
  const ctx = canvas.getContext('2d');
  const INK = '17,18,20', ORANGE = '255,90,31', PAPER = '250,250,248';

  let W, H, dpr, base, lens, joints, target, goal, mouseActive = false, lastMove = 0, visible = true, stopped = false;
  arm2d.stop = () => { stopped = true; };

  function layout() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = hero.clientWidth; H = hero.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    base = { x: W * 0.86, y: H };
    const reach = Math.min(H * 0.42, W * 0.55);
    lens = [reach * 0.42, reach * 0.36, reach * 0.22];
    joints = [{ ...base }];
    let a = -Math.PI / 2;
    lens.forEach((l, i) => {
      a += i === 0 ? 0 : 0.6;
      const p = joints[i];
      joints.push({ x: p.x + Math.cos(a) * l, y: p.y + Math.sin(a) * l });
    });
    target = target || { x: base.x - reach * 0.5, y: H - reach * 0.7 };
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
    const ee = joints[joints.length - 1];

    // target reticle + dashed line from the end-effector
    ctx.strokeStyle = `rgba(${ORANGE},0.8)`;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(ee.x, ee.y); ctx.lineTo(target.x, target.y); ctx.stroke();
    ctx.setLineDash([]);
    const s = 9 + Math.sin(time / 300) * 2;
    ctx.beginPath(); ctx.arc(target.x, target.y, s, 0, Math.PI * 2); ctx.stroke();

    // base pedestal
    ctx.fillStyle = `rgba(${PAPER},1)`;
    ctx.strokeStyle = `rgba(${INK},0.85)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(base.x - 54, H); ctx.lineTo(base.x - 34, H - 30); ctx.lineTo(base.x + 34, H - 30); ctx.lineTo(base.x + 54, H);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    // links: ink outline, paper fill
    const widths = [24, 18, 12];
    for (let i = 0; i < joints.length - 1; i++) {
      const a = joints[i], b = joints[i + 1];
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(${INK},0.85)`;
      ctx.lineWidth = widths[i] + 3;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = `rgba(${PAPER},1)`;
      ctx.lineWidth = widths[i];
      ctx.stroke();
    }
    // joints
    joints.slice(0, -1).forEach((j, i) => {
      const r = [15, 12, 9][i];
      ctx.fillStyle = `rgba(${ORANGE},1)`;
      ctx.strokeStyle = `rgba(${INK},0.85)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(j.x, j.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
    // gripper
    const p = joints[joints.length - 2];
    const ang = Math.atan2(ee.y - p.y, ee.x - p.x);
    const open = 0.45 + Math.sin(time / 500) * 0.12;
    ctx.strokeStyle = `rgba(${INK},0.85)`;
    ctx.lineWidth = 3;
    [-1, 1].forEach(sd => {
      const a1 = ang + sd * open;
      const m = { x: ee.x + Math.cos(a1) * 13, y: ee.y + Math.sin(a1) * 13 };
      ctx.beginPath(); ctx.moveTo(ee.x, ee.y); ctx.lineTo(m.x, m.y);
      ctx.lineTo(m.x + Math.cos(ang) * 11, m.y + Math.sin(ang) * 11); ctx.stroke();
    });

    if (readout) {
      const abs = [];
      for (let i = 0; i < joints.length - 1; i++)
        abs.push(Math.atan2(joints[i + 1].y - joints[i].y, joints[i + 1].x - joints[i].x));
      const rel = abs.map((a, i) => {
        let v = i === 0 ? -(a + Math.PI / 2) : -(a - abs[i - 1]);
        v = Math.atan2(Math.sin(v), Math.cos(v));
        return (v * 180 / Math.PI).toFixed(1);
      });
      readout.innerHTML = `// ik: FABRIK · ${mouseActive ? 'tracking' : 'idle'}<br>// θ1 ${rel[0]}°  θ2 ${rel[1]}°  θ3 ${rel[2]}°`;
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
          x: base.x + Math.sin(t * 0.5) * total * 0.6 - total * 0.2,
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
    if (e.pointerType === 'touch') return;
    const r = canvas.getBoundingClientRect();
    goal = { x: e.clientX - r.left, y: e.clientY - r.top };
    mouseActive = true;
    lastMove = performance.now();
  });
  hero.addEventListener('pointerleave', () => { lastMove = 0; });
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(hero);
  new ResizeObserver(() => {
    if (hero.clientWidth === W && hero.clientHeight === H) return;
    target = null; goal = null; layout(); if (reduceMotion) { fabrik(target); draw(0); }
  }).observe(hero);

  layout();
  if (reduceMotion) { fabrik(target); draw(0); }
  else requestAnimationFrame(frame);
});

/* ---------- 3D: hero arm (desktop) and the dotted quadruped, from js/three-scenes.js ---------- */
safe('three', () => {
  if (!hasWebGL) return;

  // Hero arm (the 2D arm stays only as the no-WebGL fallback).
  const hero = document.getElementById('top');
  if (hero && !reduceMotion) {
    const photo = hero.querySelector('.h-photo');
    const title = hero.querySelector('.h-title');
    const anchor = () => {
      const h = hero.getBoundingClientRect(), p = photo.getBoundingClientRect();
      if (innerWidth < 760) {
        // Phones: stand on the photo's top edge, in the space right of the name.
        const t = title.getBoundingClientRect();
        return { x: h.width * 0.76, y: p.top - h.top, h: (p.top - t.top) * 0.95, float: true };
      }
      // Wider screens: stand in the free column to the right of the big photo.
      return {
        x: p.right - h.left + (h.right - p.right) * 0.62,
        y: p.bottom - h.top,
        h: p.height * 0.62,
      };
    };
    const idle = window.requestIdleCallback || (f => setTimeout(f, 300));
    idle(() => loadScenes()
      .then(m => m.initHeroArm({
        hero,
        anchor,
        readout: document.getElementById('ik-readout'),
        onReady: () => setTimeout(() => arm2d.stop(), 900),
      }))
      .catch(e => console.warn('hero 3D', e)), { timeout: 1500 });
  }

  // Dotted quadruped behind the Projects heading: load when it's about to scroll into view.
  const stage = document.getElementById('dog-stage');
  if (stage) {
    const obs = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      obs.disconnect();
      loadScenes()
        .then(m => m.initPointDog({ stage, canvas: document.getElementById('dog-canvas') }))
        .catch(e => console.warn('dog 3D', e));
    }, { rootMargin: '300px 0px' });
    obs.observe(stage);
  }
});
