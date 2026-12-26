// Live simulation of the 11-state network from
// https://github.com/chinwas/dissipation-coherence-11-states (rates.json).
(() => {
  const RATES = [
    [0, 3330, 0, 0, 0, 0, 0, 0, 2700, 36060, 0],
    [5600, 0, 39200, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 450, 0, 44100, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 450, 0, 44100, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 400, 0, 44400, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 420, 0, 32760, 0, 0, 0, 8910],
    [0, 0, 0, 0, 0, 3600, 0, 43080, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 3000, 0, 43080, 0, 0],
    [43680, 0, 0, 0, 0, 0, 0, 3000, 0, 0, 0],
    [891, 0, 0, 0, 0, 0, 0, 0, 0, 0, 11349],
    [0, 0, 0, 0, 0, 3606, 0, 0, 0, 8634, 0],
  ];
  const WEIGHT = [120, 9, 8, 8, 9, 120, 90, 90, 90, 1200, 1200]; // stationary law x 2944
  const OMEGA = 18210.60388567;
  const SLOW = 25000;                             // screen seconds per unit of model time
  const PERIOD = (2 * Math.PI / OMEGA) * SLOW;    // one oscillation, in screen seconds
  const N = 400, STATES = 11, SPAN = 1.25 * PERIOD, STEP = 0.01;
  const K = RATES.map(r => r.map(x => x / SLOW));
  const OUT = K.map(r => r.reduce((a, b) => a + b, 0));
  const PATH = ["ink", "thin", "thin", "thin", "thin", "ink", "back", "back", "back", "busy", "busy"];
  // Position along the network (from state 1 to state 6) and across it.
  const POS = [[.06, .5], [.25, .53], [.417, .53], [.583, .53], [.75, .53], [.94, .5],
               [.77, .86], [.5, .86], [.23, .86], [.33, .2], [.67, .2]];

  const net = document.getElementById("net"), chart = document.getElementById("chart");
  const from = document.getElementById("from"), pauseBtn = document.getElementById("pause");
  const g = net.getContext("2d"), c = chart.getContext("2d");
  for (let i = 0; i < STATES; i++) from.add(new Option(i + 1, i));

  let col = {}, W = 0, H = 0, nodes = [], gap = 4, dotR = 1.8;
  let dots = [], slots = [], p = [], t = 0, simTrace = [], eqTrace = [];
  let running = !matchMedia("(prefers-reduced-motion: reduce)").matches, visible = true, last = 0, raf = 0;

  function readColours() {
    const s = getComputedStyle(document.documentElement);
    for (const n of ["bg", "ink", "soft", "line", "busy", "thin", "back"]) col[n] = s.getPropertyValue("--" + n).trim();
  }
  function fit(canvas, ctx) {
    const d = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    return [w, h];
  }
  function layout() {
    [W, H] = fit(net, g);
    const tall = W < 640;
    gap = tall ? 3.5 : 5; dotR = tall ? 1.6 : 2.2;
    nodes = POS.map(([u, v]) => tall ? [v * W, 24 + u * (H - 48)] : [u * W, v * H]);
    fit(chart, c);
  }
  // Dot number k of a state sits on a sunflower spiral around the state.
  function spot(state, k) {
    const r = gap * Math.sqrt(k + .5) * .95, a = k * 2.399963;
    return [nodes[state][0] + r * Math.cos(a), nodes[state][1] + r * Math.sin(a)];
  }
  const ring = i => Math.max(gap * Math.sqrt(N * WEIGHT[i] / 2944) + dotR + 2, 6);

  function move(d, to) {
    const list = slots[d.s], end = list.pop();
    if (end !== d) { list[d.k] = end; end.k = d.k; }
    d.s = to; d.k = slots[to].length; slots[to].push(d);
  }
  function start(state) {
    from.value = state;
    slots = Array.from({ length: STATES }, () => []);
    if (!dots.length) dots = Array.from({ length: N }, () => ({ x: nodes[state][0], y: nodes[state][1] }));
    for (const d of dots) { d.s = state; d.k = slots[state].length; slots[state].push(d); }
    p = Array(STATES).fill(0); p[state] = 1;
    t = 0; simTrace = []; eqTrace = []; record();
  }
  function record() {
    if (t > SPAN) return;
    simTrace.push([t, (slots[9].length + slots[10].length) / N]);
    eqTrace.push([t, p[9] + p[10]]);
  }
  const flow = q => q.map((_, j) => q.reduce((s, x, i) => s + x * K[i][j], 0) - q[j] * OUT[j]);
  function advance() {
    const add = (a, b, h) => a.map((x, i) => x + h * b[i]);
    const a = flow(p), b = flow(add(p, a, STEP / 2)), e = flow(add(p, b, STEP / 2)), f = flow(add(p, e, STEP));
    p = p.map((x, i) => x + STEP / 6 * (a[i] + 2 * b[i] + 2 * e[i] + f[i]));
    for (const d of dots) {
      if (Math.random() >= 1 - Math.exp(-OUT[d.s] * STEP)) continue;
      let r = Math.random() * OUT[d.s], j = 0;
      while (j < STATES - 1 && (r -= K[d.s][j]) >= 0) j++;
      move(d, j);
    }
    t += STEP; record();
  }

  function drawNet() {
    g.clearRect(0, 0, W, H);
    g.strokeStyle = col.line; g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i < STATES; i++) for (let j = i + 1; j < STATES; j++) if (K[i][j]) {
      g.moveTo(...nodes[i]); g.lineTo(...nodes[j]);
    }
    g.stroke();
    nodes.forEach(([x, y], i) => {
      g.beginPath(); g.arc(x, y, ring(i), 0, 7);
      g.fillStyle = col.bg; g.fill(); g.strokeStyle = col[PATH[i]]; g.stroke();
    });
    for (const name of ["ink", "thin", "back", "busy"]) {
      g.fillStyle = col[name]; g.beginPath();
      for (const d of dots) if (PATH[d.s] === name) { g.moveTo(d.x + dotR, d.y); g.arc(d.x, d.y, dotR, 0, 7); }
      g.fill();
    }
    g.font = "600 14px Archivo, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 5; g.strokeStyle = col.bg; g.lineJoin = "round";
    nodes.forEach(([x, y], i) => {
      const big = i > 8, ly = y + Math.max(ring(i), gap * Math.sqrt(slots[i].length) + dotR + 2) + 14;
      const text = big ? `${i + 1}:  ${Math.round(100 * slots[i].length / N)}%` : String(i + 1);
      g.strokeText(text, x, ly); g.fillStyle = col[PATH[i]]; g.fillText(text, x, ly);
    });
  }
  function drawChart() {
    const w = chart.clientWidth, h = chart.clientHeight, L = 44, R = w - 14, T = 10, B = h - 28;
    const X = s => L + (R - L) * s / SPAN, Y = v => B - (B - T) * v;
    c.clearRect(0, 0, w, h);
    c.font = "13px Archivo, system-ui, sans-serif"; c.fillStyle = col.soft; c.strokeStyle = col.line; c.lineWidth = 1;
    c.textBaseline = "middle"; c.textAlign = "right";
    for (const v of [0, .5, 1]) {
      c.beginPath(); c.moveTo(L, Y(v)); c.lineTo(R, Y(v)); c.stroke(); c.fillText(v * 100 + "%", L - 8, Y(v));
    }
    for (const [v, s, al] of [[0, "start", "left"], [.5, "half a period", "center"], [1, "one period", "center"]]) {
      c.textAlign = al; c.fillText(s, X(v * PERIOD), B + 17);
    }
    const line = (d, colour, width) => {
      c.strokeStyle = colour; c.lineWidth = width; c.beginPath();
      d.forEach(([s, v], i) => i ? c.lineTo(X(s), Y(v)) : c.moveTo(X(s), Y(v))); c.stroke();
    };
    line(simTrace, col.busy, 3); line(eqTrace, col.ink, 1.5);
  }
  function glide(dt) {
    const f = 1 - Math.exp(-dt * 11);
    for (const d of dots) { const [x, y] = spot(d.s, d.k); d.x += (x - d.x) * f; d.y += (y - d.y) * f; }
  }
  const draw = () => { drawNet(); drawChart(); };

  let owed = 0;
  function frame(now) {
    raf = 0;
    const dt = Math.min((now - last) / 1000, .05); last = now;
    for (owed += dt; owed >= STEP; owed -= STEP) advance();
    glide(dt); draw(); wake();
  }
  function wake() { if (running && visible && !raf) raf = requestAnimationFrame(frame); }
  function setRunning(on) {
    running = on; pauseBtn.textContent = on ? "Pause" : "Play";
    if (on) { last = performance.now(); wake(); } else { cancelAnimationFrame(raf); raf = 0; }
  }
  function settle() { while (t < SPAN) advance(); glide(100); draw(); } // still picture for reduced motion

  document.getElementById("restart").onclick = () => { start(+from.value); setRunning(true); };
  from.onchange = () => { start(+from.value); setRunning(true); };
  pauseBtn.onclick = () => setRunning(!running);
  net.onclick = e => {
    const near = nodes.map(([x, y], i) => [Math.hypot(e.offsetX - x, e.offsetY - y) - ring(i), i]).sort((a, b) => a[0] - b[0])[0];
    if (near[0] < 30) { start(near[1]); setRunning(true); }
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = performance.now(); wake(); }).observe(document.querySelector(".live"));
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { readColours(); draw(); });
  let width = 0;
  addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; layout(); glide(100); draw(); } });

  width = innerWidth; readColours(); layout(); start(0); setRunning(running);
  if (running) draw(); else settle();
  document.fonts?.ready.then(draw);
})();
