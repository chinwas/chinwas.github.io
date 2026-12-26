// Fits a flat universe to 1048 supernovae in the browser.
// Method and likelihood follow https://github.com/chinwas/Observational_Cosmology:
// chi-squared on the distance moduli, sampled with the affine-invariant stretch move used by emcee.
(() => {
  const C = 299792.458, WALKERS = 40, MAX_STEPS = 2500;
  const BOX = { h: [55, 85], o: [0.15, 0.45] };
  const $ = id => document.getElementById(id);
  const sky = $("sky"), plane = $("plane"), S = sky.getContext("2d"), P = plane.getContext("2d");
  const slider = $("mag"), pauseBtn = $("pause");
  const n = SUPERNOVAE.length, Z = SUPERNOVAE.map(s => s[0]), MB = SUPERNOVAE.map(s => s[1]), W = SUPERNOVAE.map(s => 1 / s[2] ** 2);

  // Comoving distance integral on an even grid in ln(1+z), Simpson's rule on each cell.
  const CELLS = 240, TOP = Math.log(3.5), DX = TOP / CELLS, table = new Float64Array(CELLS + 1);
  const LN = Z.map(z => Math.log(1 + z) / DX), CELL = LN.map(Math.floor), PART = LN.map((x, i) => x - CELL[i]);
  const f = (x, o) => { const a = Math.exp(x); return a / Math.sqrt(o * a * a * a + 1 - o); };
  function fill(o) {
    let left = f(0, o); table[0] = 0;
    for (let i = 0; i < CELLS; i++) {
      const right = f((i + 1) * DX, o);
      table[i + 1] = table[i] + DX / 6 * (left + 4 * f((i + .5) * DX, o) + right); left = right;
    }
  }
  const shape = (x, integral) => 5 * Math.log10(Math.exp(x) * integral * C) + 25; // distance modulus + 5 log10(H0)
  function chi2(h, o, M) {
    fill(o);
    const off = 5 * Math.log10(h); let sum = 0;
    for (let i = 0; i < n; i++) {
      const c = CELL[i], q = PART[i], a = q * DX, x0 = c * DX;
      const inside = table[c] + a / 6 * (f(x0, o) + 4 * f(x0 + a / 2, o) + f(x0 + a, o));
      const r = MB[i] - M - (shape(x0 + a, inside) - off);
      sum += r * r * W[i];
    }
    return sum;
  }

  let M = -19.35, walkers = [], history = [], steps = 0, half = 0, clock = 0, lit = 0;
  let running = true, visible = true, raf = 0, last = 0, col = {}, view = null, sw, sh, pw, ph;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const between = ([a, b]) => a + Math.random() * (b - a);
  const inBox = (h, o) => h > BOX.h[0] && h < BOX.h[1] && o > BOX.o[0] && o < BOX.o[1];

  function reset() {
    walkers = Array.from({ length: WALKERS }, () => {
      const w = { h: between(BOX.h), o: between(BOX.o) }; w.c = chi2(w.h, w.o, M); w.x = w.h; w.y = w.o; return w;
    });
    history = []; steps = 0; half = 0; clock = 0; view = { h: [...BOX.h], o: [...BOX.o] };
  }
  // One half of the ensemble moves along lines through walkers of the other half (Goodman & Weare 2010).
  function advance() {
    const mid = WALKERS / 2;
    for (let i = 0; i < mid; i++) {
      const w = walkers[half * mid + i], other = walkers[(1 - half) * mid + Math.floor(Math.random() * mid)];
      const g = (1 + Math.random()) ** 2 / 2;               // density 1/sqrt(g) on [1/2, 2]
      const h = other.h + g * (w.h - other.h), o = other.o + g * (w.o - other.o);
      if (!inBox(h, o)) continue;
      const c = chi2(h, o, M);
      if (Math.log(Math.random()) < Math.log(g) + (w.c - c) / 2) { w.h = h; w.o = o; w.c = c; }
    }
    half = 1 - half;
    if (!half) { steps++; history.push(walkers.map(w => [w.h, w.o])); }
  }
  const age = (h, o) => 977.792 * 2 / (3 * h * Math.sqrt(1 - o)) * Math.asinh(Math.sqrt((1 - o) / o)); // billion years
  function summary() {
    const kept = history.slice(history.length >> 1).flat();
    const stat = fn => {
      let a = 0, b = 0; for (const s of kept) { const v = fn(s); a += v; b += v * v; }
      a /= kept.length; return [a, Math.sqrt(Math.max(0, b / kept.length - a * a))];
    };
    return { h: stat(s => s[0]), o: stat(s => s[1]), t: stat(s => age(...s)) };
  }
  function report() {
    const ready = steps >= 120;
    $("status").textContent = steps >= MAX_STEPS ? `Finished: ${(MAX_STEPS * WALKERS).toLocaleString("en")} guesses`
      : ready ? `Measuring, step ${steps}` : "Searching";
    if (!ready) { for (const id of ["h0", "om", "age"]) $(id).textContent = "…"; return; }
    const s = summary(), put = (id, [a, b], d) => { $(id).textContent = `${a.toFixed(d)} ± ${b.toFixed(d)}`; };
    put("h0", s.h, 1); put("om", s.o, 3); put("age", s.t, 1);
  }

  function colours() {
    const s = getComputedStyle(document.documentElement);
    for (const k of ["bg", "ink", "soft", "line", "near", "mid", "far", "busy"]) col[k] = s.getPropertyValue("--" + k).trim();
  }
  function fit(canvas, g) {
    const d = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); g.setTransform(d, 0, 0, d, 0, 0);
    return [w, h];
  }
  function size() { [sw, sh] = fit(sky, S); [pw, ph] = fit(plane, P); }
  const FONT = "13px Archivo, system-ui, sans-serif";

  function drawSky() {
    const L = 34, R = sw - 8, T = 10, B = sh - 46, lo = Math.log10(.0085), hi = Math.log10(2.6);
    const X = z => L + (R - L) * (Math.log10(z) - lo) / (hi - lo), Y = m => B - (B - T) * (m - 32) / 14.5;
    S.clearRect(0, 0, sw, sh); S.font = FONT; S.lineWidth = 1; S.textBaseline = "middle";
    S.strokeStyle = col.line; S.fillStyle = col.soft; S.textAlign = "right";
    for (const m of [34, 38, 42, 46]) { S.beginPath(); S.moveTo(L, Y(m)); S.lineTo(R, Y(m)); S.stroke(); S.fillText(m, L - 8, Y(m)); }
    S.textAlign = "center";
    for (const z of [.01, .1, 1]) S.fillText(z, X(z), B + 14);
    S.fillText(sw < 560 ? "Redshift" : "Redshift: how much space has stretched since the light set out", (L + R) / 2, B + 34);
    S.textAlign = "left"; S.fillText(sw < 560 ? "Distance modulus" : "Distance modulus: fainter and farther is higher", L + 8, T + 32);
    // One curve for each walker's current guess.
    S.strokeStyle = col.ink; S.globalAlpha = .28; S.lineWidth = 1.2;
    S.save(); S.beginPath(); S.rect(L, T, R - L, B - T); S.clip();
    if (lit >= n) for (const w of walkers) {
      fill(w.o); const off = 5 * Math.log10(w.h); S.beginPath();
      for (let i = 1; i <= CELLS; i += i < 24 ? 1 : 6) S.lineTo(X(Math.exp(i * DX) - 1), Y(shape(i * DX, table[i]) - off));
      S.stroke();
    }
    S.restore();
    const r = sw < 560 ? 1.5 : 2.1;
    for (const [colour, a, b] of [[col.near, 0, .1], [col.mid, .1, .4], [col.far, .4, 9]]) {
      S.fillStyle = S.strokeStyle = colour; S.lineWidth = 1;
      S.globalAlpha = .2; S.beginPath();
      for (let i = 0; i < lit; i++) if (Z[i] >= a && Z[i] < b) {
        const e = 1 / Math.sqrt(W[i]), x = X(Z[i]); S.moveTo(x, Y(MB[i] - M - e)); S.lineTo(x, Y(MB[i] - M + e));
      }
      S.stroke(); S.globalAlpha = .85; S.beginPath();
      for (let i = 0; i < lit; i++) if (Z[i] >= a && Z[i] < b) {
        const x = X(Z[i]), y = Y(MB[i] - M), rr = lit < n ? r + 7 * Math.max(0, 1 - (lit - i) / 60) : r;
        S.moveTo(x + rr, y); S.arc(x, y, rr, 0, 7);
      }
      S.fill();
    }
    S.globalAlpha = 1;
  }
  function follow(rate) { // zoom the parameter plot onto the walkers
    for (const [k, least] of [["h", 2.4], ["o", .13]]) {
      const v = walkers.map(w => w[k]).sort((a, b) => a - b), a = v[1], b = v[WALKERS - 2];
      const half = Math.max(least, (b - a) * 1.7) / 2, mid = (a + b) / 2;
      const want = [Math.max(BOX[k][0], mid - half), Math.min(BOX[k][1], mid + half)];
      view[k] = view[k].map((x, i) => x + (want[i] - x) * rate);
    }
  }
  function ticks([a, b], count) {
    const raw = (b - a) / count, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 5, 10].find(m => m * p >= raw) * p, out = [];
    for (let v = Math.ceil(a / s) * s; v <= b; v += s) out.push([v, Math.max(0, -Math.floor(Math.log10(s) + 1e-9))]);
    return out;
  }
  function drawPlane() {
    const L = 46, R = pw - 8, T = 28, B = ph - 46;
    const X = h => L + (R - L) * (h - view.h[0]) / (view.h[1] - view.h[0]), Y = o => B - (B - T) * (o - view.o[0]) / (view.o[1] - view.o[0]);
    P.clearRect(0, 0, pw, ph); P.font = FONT; P.textBaseline = "middle"; P.lineWidth = 1; P.strokeStyle = col.line; P.fillStyle = col.soft;
    P.textAlign = "center";
    for (const [v, d] of ticks(view.h, 5)) { P.beginPath(); P.moveTo(X(v), T); P.lineTo(X(v), B); P.stroke(); P.fillText(v.toFixed(d), X(v), B + 14); }
    P.fillText("Expansion rate H₀ (km/s/Mpc)", (L + R) / 2, B + 34);
    P.textAlign = "right";
    for (const [v, d] of ticks(view.o, 5)) { P.beginPath(); P.moveTo(L, Y(v)); P.lineTo(R, Y(v)); P.stroke(); P.fillText(v.toFixed(d), L - 7, Y(v)); }
    P.save(); P.beginPath(); P.rect(L, T, R - L, B - T); P.clip();
    P.fillStyle = col.busy; P.globalAlpha = .2; P.beginPath();
    for (const set of history.slice(-110)) for (const [h, o] of set) P.rect(X(h) - 1, Y(o) - 1, 2, 2);
    P.fill(); P.globalAlpha = 1; P.fillStyle = col.ink; P.beginPath();
    for (const w of walkers) { const x = X(w.x), y = Y(w.y); P.moveTo(x + 3, y); P.arc(x, y, 3, 0, 7); }
    P.fill(); P.restore();
    P.textAlign = "left"; P.fillStyle = col.soft; P.fillText("Matter share Ωₘ", 0, 10);
  }
  const draw = () => { drawSky(); drawPlane(); };

  let owed = 0, told = 0;
  function frame(now) {
    raf = 0; const dt = Math.min((now - last) / 1000, .05); last = now;
    if (lit < n) lit = Math.min(n, lit + Math.ceil(n * dt / 2.4));
    else if (steps < MAX_STEPS) {
      clock += dt; owed += dt * Math.min(70, 7 + clock * clock * 2);
      for (; owed >= 1; owed--) advance();
    }
    const k = 1 - Math.exp(-dt * 14);
    for (const w of walkers) { w.x += (w.h - w.x) * k; w.y += (w.o - w.y) * k; }
    follow(1 - Math.exp(-dt * 2.2)); draw();
    if (now - told > 250) { told = now; report(); }
    if (steps >= MAX_STEPS) { report(); go(false); return; }
    wake();
  }
  function wake() { if (running && visible && !raf) raf = requestAnimationFrame(frame); }
  function go(on) {
    running = on; pauseBtn.textContent = on ? "Pause" : "Play"; pauseBtn.disabled = !on && steps >= MAX_STEPS;
    if (on) { last = performance.now(); wake(); } else { cancelAnimationFrame(raf); raf = 0; }
  }
  function finish() { // no animation: compute, then show the result
    lit = n; while (steps < 500) advance();
    for (const w of walkers) { w.x = w.h; w.y = w.o; }
    follow(1); draw(); report();
  }
  $("restart").onclick = () => { reset(); report(); calm ? finish() : go(true); };
  pauseBtn.onclick = () => go(!running);
  slider.oninput = () => {
    M = -slider.value; $("magv").textContent = `−${(+slider.value).toFixed(2)}`;
    for (const w of walkers) w.c = chi2(w.h, w.o, M);
    history = []; steps = 0; clock = Math.max(clock, 3); report();
    calm ? finish() : go(true);
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = performance.now(); wake(); }).observe(document.querySelector(".live"));
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { colours(); draw(); });
  let width = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; size(); draw(); } });

  slider.value = 19.35; colours(); size(); reset(); report();
  if (calm) { pauseBtn.hidden = true; finish(); } else { draw(); go(true); }
  document.fonts?.ready.then(draw);
  window.cosmologyFit = { chi2, summary, age };
})();
