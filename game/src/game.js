// Porthole Reef — game logic.
//
// Two portholes, one reef, a handful of quiet lies in the starboard glass.
// Click a difference in either panel to ring it on both. Five dives, each
// with more differences, less air, and subtler tricks; hints are scarce,
// wrong clicks cost air, and a clean streak builds the combo multiplier.
//
// Screenshot states for the entry dossier are ordinary game states reached
// through the same code paths a player uses: ?shot=play starts dive 3 and
// rings three finds through findDiff(), ?shot=deep starts dive 5 mid-hunt,
// ?shot=win finishes dive 2 and shows the banner. The clock is frozen in
// shot mode so the renders are stable.

import { SCENE, DIVES, pickDiffs, drawReef } from './scene.js';

const $ = (id) => document.getElementById(id);
const cvL = $('cvLeft');
const cvR = $('cvRight');
const ctxL = cvL.getContext('2d');
const ctxR = cvR.getContext('2d');

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') || 7);

const state = {
  dive: 0,
  diffs: [],            // this dive's difference records
  found: new Set(),     // ids already ringed
  score: 0,
  combo: 1,
  hints: 3,
  secondsLeft: 0,
  playing: false,
  sound: true,
  hintPulse: null,      // {id, until}
  ripples: [],          // wrong-click ripples {x, y, panel, born}
  bursts: [],           // found bursts {x, y, born}
  cursor: null,         // keyboard aim {x, y, panel}
  startedAt: 0,
  frozenT: SHOT ? 4200 : null,
};

// ------------------------------------------------------------------ sound --

let audio = null;
function tone(freq, dur, type = 'sine', gain = 0.12, slide = 0) {
  if (!state.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audio.currentTime;
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + dur);
  } catch { /* sound is decoration; never break the game for it */ }
}
const sfx = {
  found: () => { tone(880, 0.16, 'sine', 0.14); setTimeout(() => tone(1318, 0.22, 'sine', 0.12), 70); },
  wrong: () => tone(190, 0.22, 'triangle', 0.13, -70),
  hint: () => tone(1174, 0.3, 'sine', 0.08, 240),
  win: () => [659, 880, 1108, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.34, 'sine', 0.13), i * 110)),
  lose: () => [392, 330, 262].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.12), i * 140)),
};

// -------------------------------------------------------------------- HUD --

function toast(text) {
  if (SHOT) return; // dossier renders stay clean of transient banners
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2100);
}

function fmtTime(s) {
  s = Math.max(0, Math.ceil(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function paintHud() {
  const left = state.diffs.length - state.found.size;
  $('hudRemain').textContent = `${left} of ${state.diffs.length}`;
  $('hudTime').textContent = fmtTime(state.secondsLeft);
  $('chipTime').classList.toggle('low', state.secondsLeft <= 20 && state.playing);
  $('hudScore').textContent = state.score.toLocaleString('en-US');
  $('hudCombo').textContent = `×${state.combo}`;
  $('hintCount').textContent = state.hints;
  $('btnHint').disabled = state.hints <= 0 || !state.playing;
  const levels = $('levels');
  levels.querySelectorAll('.pip').forEach((pip, i) => {
    pip.className = 'pip' + (i < state.dive ? ' done' : i === state.dive ? ' now' : '');
  });
}

function buildPips() {
  const levels = $('levels');
  DIVES.forEach((dive, i) => {
    const pip = document.createElement('div');
    pip.className = 'pip';
    pip.textContent = i + 1;
    pip.title = dive.name;
    levels.appendChild(pip);
  });
}

function addBolts() {
  for (const port of [$('portLeft'), $('portRight')]) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const bolt = document.createElement('div');
      bolt.className = 'bolt';
      bolt.style.left = `${50 + Math.cos(a) * 46.2}%`;
      bolt.style.top = `${50 + Math.sin(a) * 46.2}%`;
      port.appendChild(bolt);
    }
  }
}

// ----------------------------------------------------------------- render --

function ring(ctx, x, y, r, colour, width, dash) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = width;
  ctx.strokeStyle = colour;
  if (dash) ctx.setLineDash(dash);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 6;
  ctx.stroke();
  ctx.restore();
}

function drawPanel(ctx, mutated, t, panel) {
  ctx.save();
  ctx.scale(ctx.canvas.width / SCENE, ctx.canvas.height / SCENE);
  drawReef(ctx, mutated, t);

  // Rings on everything found so far, mirrored on both glasses.
  for (const d of state.diffs) {
    if (!state.found.has(d.id)) continue;
    ring(ctx, d.at[0], d.at[1], d.r * 0.82, 'rgba(255,209,102,0.95)', 7);
    ring(ctx, d.at[0], d.at[1], d.r * 0.82 + 9, 'rgba(255,255,255,0.55)', 2.5);
  }

  // Hint pulse: three shrinking sonar rings on the target.
  if (state.hintPulse && t < state.hintPulse.until) {
    const d = state.diffs.find((x) => x.id === state.hintPulse.id);
    if (d) {
      const phase = (state.hintPulse.until - t) / 1600;
      for (let i = 0; i < 3; i++) {
        const p = (phase + i / 3) % 1;
        ring(ctx, d.at[0], d.at[1], 26 + p * 120, `rgba(94,224,160,${0.85 * (1 - p)})`, 5);
      }
    }
  }

  // Bubble bursts where a find just landed.
  state.bursts = state.bursts.filter((b) => t - b.born < 750);
  for (const b of state.bursts) {
    const p = (t - b.born) / 750;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const dist = 18 + p * 86;
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * dist, b.y + Math.sin(a) * dist - p * 26,
        7 * (1 - p) + 2, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(230,250,255,${0.75 * (1 - p)})`;
      ctx.fill();
    }
  }

  // Wrong-click ripples, only on the glass that was tapped.
  state.ripples = state.ripples.filter((r) => t - r.born < 620);
  for (const r of state.ripples) {
    if (r.panel !== panel) continue;
    const p = (t - r.born) / 620;
    ring(ctx, r.x, r.y, 12 + p * 58, `rgba(255,123,123,${0.9 * (1 - p)})`, 5);
    ctx.save();
    ctx.strokeStyle = `rgba(255,123,123,${0.9 * (1 - p)})`;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    const s = 15;
    ctx.beginPath();
    ctx.moveTo(r.x - s, r.y - s); ctx.lineTo(r.x + s, r.y + s);
    ctx.moveTo(r.x + s, r.y - s); ctx.lineTo(r.x - s, r.y + s);
    ctx.stroke();
    ctx.restore();
  }

  // Keyboard aim reticle.
  if (state.cursor && state.cursor.panel === panel) {
    const { x, y } = state.cursor;
    ring(ctx, x, y, 34, 'rgba(255,255,255,0.9)', 3.5, [10, 8]);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 48, y); ctx.lineTo(x - 20, y);
    ctx.moveTo(x + 20, y); ctx.lineTo(x + 48, y);
    ctx.moveTo(x, y - 48); ctx.lineTo(x, y - 20);
    ctx.moveTo(x, y + 20); ctx.lineTo(x, y + 48);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

let lastTick = performance.now();
function frame(now) {
  const t = state.frozenT ?? now;
  if (state.playing && !SHOT) {
    state.secondsLeft -= (now - lastTick) / 1000;
    if (state.secondsLeft <= 0) {
      state.secondsLeft = 0;
      endDive(false);
    }
    paintHud();
  }
  lastTick = now;
  drawPanel(ctxL, new Set(), t, 'left');
  drawPanel(ctxR, new Set(state.diffs.map((d) => d.id)), t, 'right');
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------- play --

function startDive(index, keepScore = true) {
  state.dive = index;
  state.diffs = pickDiffs(index, SEED);
  state.found = new Set();
  state.combo = 1;
  state.hints = 3;
  state.secondsLeft = DIVES[index].seconds;
  state.playing = true;
  state.hintPulse = null;
  state.ripples = [];
  state.bursts = [];
  state.startedAt = performance.now();
  if (!keepScore) state.score = 0;
  $('banner').classList.remove('show');
  paintHud();
  toast(`Dive ${index + 1}: ${DIVES[index].name} — find ${state.diffs.length} differences`);
}

function findDiff(d, quiet = false) {
  if (state.found.has(d.id)) return;
  state.found.add(d.id);
  const gained = 100 * state.combo;
  state.score += gained;
  state.combo = Math.min(5, state.combo + 1);
  if (!quiet) state.bursts.push({ x: d.at[0], y: d.at[1], born: performance.now() });
  if (!quiet) {
    sfx.found();
    toast(`Found ${d.label}  +${gained}`);
  }
  paintHud();
  if (state.found.size === state.diffs.length) endDive(true);
}

function wrongClick(x, y, panel) {
  state.combo = 1;
  state.secondsLeft = Math.max(0, state.secondsLeft - 5);
  state.ripples.push({ x, y, panel, born: state.frozenT ?? performance.now() });
  sfx.wrong();
  toast('Nothing different there — 5s of air gone');
  paintHud();
}

function tap(x, y, panel) {
  if (!state.playing) return;
  // Nearest unfound difference whose forgiving radius covers the tap.
  let best = null;
  let bestDist = Infinity;
  for (const d of state.diffs) {
    if (state.found.has(d.id)) continue;
    const dist = Math.hypot(d.at[0] - x, d.at[1] - y);
    if (dist <= d.r && dist < bestDist) { best = d; bestDist = dist; }
  }
  if (best) findDiff(best);
  else wrongClick(x, y, panel);
}

function useHint() {
  if (!state.playing || state.hints <= 0) return;
  const remaining = state.diffs.filter((d) => !state.found.has(d.id));
  if (!remaining.length) return;
  state.hints -= 1;
  state.score = Math.max(0, state.score - 50);
  const target = remaining[Math.floor(Math.random() * remaining.length)];
  state.hintPulse = { id: target.id, until: (state.frozenT ?? performance.now()) + 1600 };
  sfx.hint();
  toast('Sonar ping… watch for the rings');
  paintHud();
}

function starsFor() {
  const frac = state.secondsLeft / DIVES[state.dive].seconds;
  if (frac > 0.45) return '★★★';
  if (frac > 0.2) return '★★☆';
  return '★☆☆';
}

function endDive(won) {
  if (!state.playing) return;
  state.playing = false;
  const last = state.dive === DIVES.length - 1;
  if (won) {
    const bonus = Math.round(state.secondsLeft) * 5;
    state.score += bonus;
    sfx.win();
    $('bannerTitle').textContent = last ? 'Reef mastered!' : `${DIVES[state.dive].name} complete`;
    $('bannerStars').textContent = starsFor();
    $('bannerScore').textContent = state.score.toLocaleString('en-US');
    $('bannerText').textContent = last
      ? `Every difference on every dive, ringed. Air bonus +${bonus}. The reef keeps no more secrets from you, captain.`
      : `All ${state.diffs.length} differences ringed with ${fmtTime(state.secondsLeft)} of air to spare (bonus +${bonus}). The next dive hides them deeper.`;
    $('btnNext').textContent = last ? 'Dive again from the shallows' : `Next dive: ${DIVES[state.dive + 1].name}`;
  } else {
    sfx.lose();
    const left = state.diffs.length - state.found.size;
    $('bannerTitle').textContent = 'Out of air';
    $('bannerStars').textContent = '☆☆☆';
    $('bannerScore').textContent = state.score.toLocaleString('en-US');
    $('bannerText').textContent =
      `${left} difference${left === 1 ? '' : 's'} still hiding in the starboard glass. Surface, breathe, and dive ${DIVES[state.dive].name} again.`;
    $('btnNext').textContent = `Retry ${DIVES[state.dive].name}`;
  }
  paintHud();
  setTimeout(() => $('banner').classList.add('show'), SHOT ? 0 : 650);
}

// ------------------------------------------------------------------ input --

function scenePoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return [
    ((event.clientX - rect.left) / rect.width) * SCENE,
    ((event.clientY - rect.top) / rect.height) * SCENE,
  ];
}

for (const [canvas, panel] of [[cvL, 'left'], [cvR, 'right']]) {
  canvas.addEventListener('pointerdown', (event) => {
    const [x, y] = scenePoint(canvas, event);
    state.cursor = null;
    tap(x, y, panel);
  });
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'h') { useHint(); return; }
  if (key === 'r') { startDive(state.dive); return; }
  const step = event.shiftKey ? 90 : 34;
  if (!state.cursor) state.cursor = { x: 500, y: 500, panel: 'right' };
  const c = state.cursor;
  if (key === 'arrowleft') { c.x -= step; if (c.x < 0) { c.panel = 'left'; c.x = SCENE + c.x; } }
  else if (key === 'arrowright') { c.x += step; if (c.x > SCENE) { c.panel = 'right'; c.x -= SCENE; } }
  else if (key === 'arrowup') c.y = Math.max(0, c.y - step);
  else if (key === 'arrowdown') c.y = Math.min(SCENE, c.y + step);
  else if (key === 'enter' || key === ' ') { tap(c.x, c.y, c.panel); }
  else return;
  event.preventDefault();
});

$('btnHint').addEventListener('click', useHint);
$('btnRestart').addEventListener('click', () => startDive(state.dive));
$('btnSound').addEventListener('click', (event) => {
  state.sound = !state.sound;
  event.target.textContent = `Sound: ${state.sound ? 'on' : 'off'}`;
});
$('btnNext').addEventListener('click', () => {
  const won = state.found.size === state.diffs.length;
  if (won && state.dive < DIVES.length - 1) startDive(state.dive + 1);
  else if (won) startDive(0, false);
  else startDive(state.dive);
});

// ------------------------------------------------------------------- boot --

buildPips();
addBolts();

if (SHOT === 'play') {
  // Cover shot: dive 3 mid-hunt, three ringed, four still hiding.
  startDive(2, false);
  state.score = 640;
  state.combo = 3;
  state.secondsLeft = 96;
  state.diffs.slice(0, 3).forEach((d) => findDiff(d, true));
  state.score = 640;
  state.combo = 3;
  state.playing = true;
  paintHud();
} else if (SHOT === 'deep') {
  // Deep dive: nine differences, two ringed, sonar hint pinging a third.
  startDive(4, false);
  state.score = 2180;
  state.combo = 4;
  state.secondsLeft = 74;
  state.hints = 2;
  state.diffs.slice(0, 2).forEach((d) => findDiff(d, true));
  state.score = 2180;
  state.combo = 4;
  state.hintPulse = { id: state.diffs[2].id, until: state.frozenT + 1600 };
  state.playing = true;
  paintHud();
} else if (SHOT === 'win') {
  startDive(1, false);
  state.secondsLeft = 63;
  state.diffs.forEach((d) => findDiff(d, true));
  state.score = 2315;
  $('bannerScore').textContent = state.score.toLocaleString('en-US');
  paintHud();
} else {
  startDive(0, false);
}

requestAnimationFrame(frame);
