/*
 * The homepage's own motion (see home.css for what each piece is and where it comes from).
 *   - fitHero: measures the hero frame so the photograph's clip starts exactly on it.
 *   - tickers: the two rows of words loop, faster and in the scroll's direction while you scroll.
 *   - prices: the week / fortnight switch, with each digit rolling to its new value.
 * Everything here only adds to a page that already reads fine without it.
 */

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ---------------------------------------------------------------- 1. the hero frame */
function fitHero() {
  const stage = document.querySelector('.hx__stage');
  const frame = stage && stage.querySelector('.hx__frame');
  const media = stage && stage.querySelector('.hx__media');
  if (!frame || !media) return;
  const fit = () => {
    const s = stage.getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    media.style.setProperty('--ct', `${Math.max(0, f.top - s.top)}px`);
    media.style.setProperty('--cr', `${Math.max(0, s.right - f.right)}px`);
    media.style.setProperty('--cb', `${Math.max(0, s.bottom - f.bottom)}px`);
    media.style.setProperty('--cl', `${Math.max(0, f.left - s.left)}px`);
  };
  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(stage);
  ro.observe(frame);
  document.fonts?.ready.then(fit);
}

/* ---------------------------------------------------------------- 2. the tickers */
function tickers() {
  const band = document.querySelector('.ticker');
  if (!band) return;
  const rows = [...band.querySelectorAll('.ticker__row')].map((row) => {
    const track = row.querySelector('.ticker__track');
    const group = track.querySelector('.ticker__group');
    return { row, track, group, dir: Number(row.dataset.dir) || 1, x: 0, width: 0 };
  });

  // Enough copies of each group to cover the screen twice, so the loop never shows a gap.
  const fill = () => {
    for (const r of rows) {
      r.track.querySelectorAll('.ticker__group[data-copy]').forEach((el) => el.remove());
      r.width = r.group.getBoundingClientRect().width;
      if (!r.width) continue;
      const copies = Math.ceil((window.innerWidth * 2) / r.width);
      for (let i = 0; i < copies; i++) {
        const copy = r.group.cloneNode(true);
        copy.dataset.copy = '';
        r.track.append(copy);
      }
      r.x = r.dir > 0 ? 0 : -r.width;
      r.track.style.transform = `translate3d(${r.x}px, 0, 0)`;
    }
  };
  fill();
  document.fonts?.ready.then(fill);
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fill, 150);
  });

  if (reduce.matches) return; // the words stand still

  const BASE = 46; // px a second at rest
  let boost = 0; // extra speed from scrolling, px a second
  let push = 0; // the latest scroll's pull on the boost
  let direction = 1; // 1 scrolling down, -1 scrolling up
  let lastY = window.scrollY;
  let lastScrollAt = performance.now();
  window.addEventListener(
    'scroll',
    () => {
      const now = performance.now();
      const dy = window.scrollY - lastY;
      const dt = Math.max(16, now - lastScrollAt);
      if (dy) direction = Math.sign(dy);
      push = Math.min(1400, (Math.abs(dy) / dt) * 1000 * 0.45);
      lastY = window.scrollY;
      lastScrollAt = now;
    },
    { passive: true },
  );

  let running = false;
  let frame = 0;
  let last = 0;
  const step = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    boost += (push - boost) * Math.min(1, dt * 8);
    push *= Math.pow(0.02, dt); // the pull fades within a second of the last scroll
    for (const r of rows) {
      if (!r.width) continue;
      r.x -= r.dir * direction * (BASE + boost) * dt;
      if (r.x <= -r.width) r.x += r.width;
      if (r.x > 0) r.x -= r.width;
      r.track.style.transform = `translate3d(${r.x}px, 0, 0)`;
    }
    frame = requestAnimationFrame(step);
  };
  const start = () => {
    if (running || document.hidden) return;
    running = true;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(frame);
  };
  let onScreen = false;
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    onScreen ? start() : stop();
  }).observe(band);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : onScreen && start()));
}

/* ---------------------------------------------------------------- 3. the price switch */
function prices() {
  const seg = document.querySelector('.seg');
  const values = [...document.querySelectorAll('.rows__value[data-week][data-fortnight]')];
  const labels = [...document.querySelectorAll('.swap[data-week][data-fortnight]')];
  if (!seg || !values.length) return;

  // Each price becomes reels of 0 to 9 (aria-hidden), with the plain text kept for screen readers.
  for (const el of values) {
    const text = el.dataset.week;
    el.textContent = '';
    const plain = document.createElement('span');
    plain.className = 'sr-only';
    plain.textContent = `$${text}`;
    const shown = document.createElement('span');
    shown.className = 'hx-price';
    shown.setAttribute('aria-hidden', 'true');
    shown.append('$');
    [...text].forEach((ch, index) => {
      if (!/\d/.test(ch)) {
        shown.append(ch);
        return;
      }
      const reel = document.createElement('span');
      reel.className = 'reel';
      const col = document.createElement('span');
      col.className = 'reel__col';
      col.style.setProperty('--n', ch);
      col.style.setProperty('--i', String(index));
      for (let d = 0; d <= 9; d++) {
        const digit = document.createElement('span');
        digit.textContent = String(d);
        col.append(digit);
      }
      reel.append(col);
      shown.append(reel);
    });
    el.append(plain, shown);
  }

  const show = (period) => {
    seg.dataset.period = period;
    seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.period === period)));
    for (const el of values) {
      const text = el.dataset[period];
      el.querySelector('.sr-only').textContent = `$${text}`;
      const cols = el.querySelectorAll('.reel__col');
      const digits = [...text].filter((ch) => /\d/.test(ch));
      cols.forEach((col, i) => col.style.setProperty('--n', digits[i]));
    }
    for (const el of labels) {
      const next = el.dataset[period];
      if (el.textContent === next) continue;
      el.classList.add('is-out');
      setTimeout(() => {
        el.textContent = next;
        el.classList.remove('is-out');
      }, reduce.matches ? 0 : 160);
    }
  };
  seg.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-period]');
    if (button) show(button.dataset.period);
  });
  seg.hidden = false;
}

fitHero();
tickers();
prices();
