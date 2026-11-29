/* Carlo.Mes Music Station — independent ambient note motion. */
(() => {
  const layer = document.querySelector('.music-float-bg');
  if (!layer) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const random = (min, max) => min + Math.random() * (max - min);
  const notes = [...layer.querySelectorAll('span')].map(el => ({
    el, x: 0, y: 0, w: 0, h: 0,
    angle: random(0, Math.PI * 2), speed: random(9, 32),
    targetSpeed: random(9, 32), turn: random(-0.28, 0.28),
    change: random(3, 9), phase: random(0, Math.PI * 2),
    spin: random(0.35, 0.85), tilt: random(5, 15)
  }));
  let width = 0, height = 0, frame = 0, last = 0, initialized = false;
  function measure() {
    const oldW = width, oldH = height;
    width = layer.clientWidth; height = layer.clientHeight;
    for (const n of notes) {
      const style = n.el.style;
      n.w = n.el.offsetWidth; n.h = n.el.offsetHeight;
      const maxX = Math.max(0, width - n.w), maxY = Math.max(0, height - n.h);
      n.x = initialized && oldW ? n.x * width / oldW : parseFloat(style.getPropertyValue('--x')) / 100 * width;
      n.y = initialized && oldH ? n.y * height / oldH : parseFloat(style.getPropertyValue('--y')) / 100 * height;
      n.x = Math.max(0, Math.min(maxX, n.x));
      n.y = Math.max(0, Math.min(maxY, n.y));
      style.left = '0'; style.top = '0'; style.animation = 'none';
      style.transform = 'translate3d(' + n.x + 'px,' + n.y + 'px,0)';
    }
    initialized = true;
  }
  function tick(now) {
    frame = 0;
    if (reduced.matches || document.hidden) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    for (const n of notes) {
      if (!n.w || !n.h) continue;
      n.change -= dt;
      if (n.change <= 0) {
        n.change = random(3, 9);
        n.turn = random(-0.38, 0.38);
        n.targetSpeed = random(9, 32);
      }
      n.speed += (n.targetSpeed - n.speed) * Math.min(1, dt * 0.65);
      n.angle += n.turn * dt;
      n.x += Math.cos(n.angle) * n.speed * dt;
      n.y += Math.sin(n.angle) * n.speed * dt;
      const maxX = Math.max(0, width - n.w), maxY = Math.max(0, height - n.h);
      if (n.x < 0 || n.x > maxX) {
        n.x = Math.max(0, Math.min(maxX, n.x));
        n.angle = Math.PI - n.angle;
      }
      if (n.y < 0 || n.y > maxY) {
        n.y = Math.max(0, Math.min(maxY, n.y));
        n.angle = -n.angle;
      }
      n.phase += dt * n.spin;
      n.el.style.transform = 'translate3d(' + n.x.toFixed(2) + 'px,' + n.y.toFixed(2) + 'px,0) rotate(' + (Math.sin(n.phase) * n.tilt).toFixed(2) + 'deg)';
    }
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0; last = 0;
    if (!reduced.matches && !document.hidden) frame = requestAnimationFrame(tick);
  }
  measure();
  window.addEventListener('resize', measure, {passive: true});
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  sync();
})();
