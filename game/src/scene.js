// Porthole Reef — the reef itself.
//
// Both portholes show the same hand-placed reef, drawn procedurally on canvas
// in a 1000x1000 scene space. The starboard picture is the same drawing with a
// chosen set of small mutations applied (a fish changes colour, the chest lid
// is shut, a starfish is gone...). Each mutation is a named difference with a
// centre and a click radius, so the game logic never has to guess where a
// difference lives: DIFFS is the single source of truth for art and rules.
//
// Nothing here loads an image, a font or anything from the network; every
// shape is paths, gradients and seeded scatter, identical on every machine.

export const SCENE = 1000;

// Deterministic scatter so both panels (and every replay) agree pixel for
// pixel. A tiny mulberry32 is plenty for pebbles and plankton.
export function rng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The difference pool. `at` is the click centre in scene space, `r` the
// forgiving radius a click may land in, `label` what the toast calls it when
// found, `hard` marks the subtle ones saved for the deeper dives.
export const DIFFS = [
  { id: 'chest-lid',    at: [742, 812], r: 96, label: 'the treasure chest lid', hard: false },
  { id: 'diver-flag',   at: [238, 300], r: 78, label: "the diver's flag", hard: false },
  { id: 'turtle-spots', at: [618, 268], r: 92, label: "the turtle's shell spots", hard: true },
  { id: 'school-fish',  at: [452, 408], r: 74, label: 'one fish in the school', hard: false },
  { id: 'starfish',     at: [318, 884], r: 70, label: 'the orange starfish', hard: false },
  { id: 'clam-pearl',   at: [512, 872], r: 76, label: 'the pearl in the clam', hard: true },
  { id: 'coral-fan',    at: [150, 640], r: 88, label: 'the sea fan coral', hard: false },
  { id: 'jelly-glow',   at: [826, 330], r: 84, label: 'the glowing jellyfish', hard: true },
  { id: 'crab-claw',    at: [610, 898], r: 72, label: "the crab's raised claw", hard: false },
  { id: 'seahorse',     at: [392, 612], r: 70, label: 'the seahorse', hard: true },
  { id: 'kelp-frond',   at: [884, 560], r: 80, label: 'the tall kelp frond', hard: false },
  { id: 'anchor-rope',  at: [128, 838], r: 84, label: 'the anchor rope', hard: true },
  { id: 'clownfish',    at: [262, 726], r: 72, label: 'the clownfish', hard: false },
  { id: 'mast-flag',    at: [560, 150], r: 70, label: 'the wreck mast flag', hard: true },
  { id: 'bubble-trail', at: [300, 176], r: 76, label: "the diver's bubble trail", hard: true },
  { id: 'octopus',      at: [452, 780], r: 84, label: 'the octopus in the rocks', hard: false },
  { id: 'shell-spiral', at: [856, 876], r: 68, label: 'the spiral shell', hard: true },
  { id: 'ray-shadow',   at: [700, 470], r: 90, label: 'the stingray', hard: false },
];

// Five dives: more differences, less air, and the subtle pool joins in.
export const DIVES = [
  { name: 'Shallows', diffs: 5, seconds: 150, hard: 0 },
  { name: 'Kelp Beds', diffs: 6, seconds: 150, hard: 1 },
  { name: 'The Wreck', diffs: 7, seconds: 140, hard: 2 },
  { name: 'Deep Reef', diffs: 8, seconds: 130, hard: 3 },
  { name: 'The Abyss Edge', diffs: 9, seconds: 120, hard: 4 },
];

// Pick this dive's differences from the seed: shuffle the easy pool and the
// hard pool separately, take the dive's quota of each, and never place two
// click centres so close that one click could claim both.
export function pickDiffs(diveIndex, seed) {
  const dive = DIVES[diveIndex];
  const rand = rng(seed * 7919 + diveIndex * 104729 + 13);
  const shuffle = (list) => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const easy = shuffle(DIFFS.filter((d) => !d.hard));
  const hard = shuffle(DIFFS.filter((d) => d.hard));
  const wanted = [
    ...hard.slice(0, dive.hard),
    ...easy.slice(0, dive.diffs - dive.hard),
  ];
  const picked = [];
  for (const d of wanted) {
    const clash = picked.some((p) => Math.hypot(p.at[0] - d.at[0], p.at[1] - d.at[1]) < 150);
    if (!clash) picked.push(d);
  }
  // Top up from whatever is left if spacing rejected one.
  for (const d of shuffle(DIFFS)) {
    if (picked.length >= dive.diffs) break;
    if (picked.includes(d)) continue;
    const clash = picked.some((p) => Math.hypot(p.at[0] - d.at[0], p.at[1] - d.at[1]) < 130);
    if (!clash) picked.push(d);
  }
  return picked;
}

// ---------------------------------------------------------------- drawing --

function ellipse(ctx, x, y, rx, ry, rot, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function circle(ctx, x, y, r, fill) {
  ellipse(ctx, x, y, r, r, 0, fill);
}

function poly(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function stroke(ctx, points, width, colour, cap = 'round') {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.lineWidth = width;
  ctx.strokeStyle = colour;
  ctx.lineCap = cap;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

// A wavy strand (kelp, tentacle, rope) from a base point upward.
function strand(ctx, x, y, height, sway, width, colour, phase = 0) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  const steps = 14;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    ctx.lineTo(x + Math.sin(phase + t * 4.2) * sway * t, y - height * t);
  }
  ctx.lineWidth = width;
  ctx.strokeStyle = colour;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function water(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, SCENE);
  g.addColorStop(0, '#2e8fb5');
  g.addColorStop(0.35, '#17708f');
  g.addColorStop(0.72, '#0d4d68');
  g.addColorStop(1, '#08374e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SCENE, SCENE);

  // Sun shafts leaning through the water.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const x = 90 + i * 205 + Math.sin(t / 2600 + i) * 14;
    const grad = ctx.createLinearGradient(x, 0, x + 190, 760);
    grad.addColorStop(0, 'rgba(190,240,255,0.20)');
    grad.addColorStop(1, 'rgba(190,240,255,0)');
    ctx.fillStyle = grad;
    poly(ctx, [[x, -20], [x + 92, -20], [x + 300, 780], [x + 150, 780]], grad);
  }
  ctx.restore();

  // Far rock silhouettes and the wreck's broken mast.
  ctx.fillStyle = 'rgba(10,52,72,0.75)';
  poly(ctx, [[-20, 760], [120, 560], [260, 700], [360, 760], [360, 1000], [-20, 1000]], 'rgba(10,52,72,0.75)');
  poly(ctx, [[1020, 720], [900, 540], [790, 690], [700, 760], [700, 1000], [1020, 1000]], 'rgba(10,52,72,0.7)');
  stroke(ctx, [[548, 560], [566, 120]], 13, 'rgba(16,44,58,0.9)');
  stroke(ctx, [[512, 250], [618, 232]], 9, 'rgba(16,44,58,0.9)');
  stroke(ctx, [[566, 120], [640, 420]], 3, 'rgba(16,44,58,0.55)');
}

function mastFlag(ctx, mutated) {
  // Tattered pennant on the wreck mast; starboard flies the other colour.
  const colour = mutated ? '#e4572e' : '#f2c14e';
  poly(ctx, [[566, 122], [640, 140], [612, 158], [642, 176], [568, 178]], colour);
  poly(ctx, [[566, 122], [600, 132], [568, 150]], 'rgba(0,0,0,0.18)');
}

function sand(ctx) {
  const g = ctx.createLinearGradient(0, 780, 0, 1000);
  g.addColorStop(0, '#e8d29a');
  g.addColorStop(1, '#c8a869');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 838);
  ctx.bezierCurveTo(240, 792, 420, 848, 620, 824);
  ctx.bezierCurveTo(800, 804, 920, 838, 1000, 820);
  ctx.lineTo(1000, 1000);
  ctx.lineTo(0, 1000);
  ctx.closePath();
  ctx.fill();

  // Caustic light arcs dancing on the sand.
  ctx.save();
  ctx.strokeStyle = 'rgba(255,250,220,0.35)';
  ctx.lineWidth = 3;
  const rand = rng(4242);
  for (let i = 0; i < 26; i++) {
    const x = rand() * 1000;
    const y = 845 + rand() * 140;
    ctx.beginPath();
    ctx.arc(x, y, 14 + rand() * 30, Math.PI * 1.08, Math.PI * 1.72);
    ctx.stroke();
  }
  ctx.restore();

  // Pebbles.
  const rand2 = rng(777);
  for (let i = 0; i < 46; i++) {
    const x = rand2() * 1000;
    const y = 848 + rand2() * 140;
    ellipse(ctx, x, y, 4 + rand2() * 9, 3 + rand2() * 5, rand2() * 3,
      ['#b59a63', '#a68a54', '#cbb27c'][i % 3]);
  }
}

function rocks(ctx) {
  const rock = (pts, base) => {
    poly(ctx, pts, base);
    poly(ctx, pts.map(([x, y]) => [x, y - 7]), 'rgba(255,255,255,0.10)');
  };
  rock([[330, 880], [380, 742], [470, 716], [540, 800], [545, 880]], '#4d6470');
  rock([[560, 880], [620, 786], [700, 800], [720, 880]], '#435a66');
  rock([[60, 880], [110, 776], [205, 800], [225, 880]], '#4d6470');
  rock([[800, 880], [850, 792], [945, 812], [960, 880]], '#435a66');
}

function kelp(ctx, t, mutated) {
  const sway = Math.sin(t / 1400) * 10;
  // Left bed.
  for (let i = 0; i < 5; i++) {
    strand(ctx, 52 + i * 26, 880, 300 + (i % 3) * 70, 26, 13 - i, i % 2 ? '#1e7a52' : '#27a06a', i * 1.3 + sway / 30);
  }
  // Right bed; the tall frond is one of the differences.
  for (let i = 0; i < 4; i++) {
    strand(ctx, 918 + i * 24, 884, 260 + (i % 2) * 60, 24, 12 - i, i % 2 ? '#27a06a' : '#1e7a52', i * 1.7);
  }
  if (!mutated) {
    strand(ctx, 884, 884, 430, 34, 15, '#2fbf7f', 0.6 + sway / 26);
    for (let i = 0; i < 5; i++) {
      const y = 800 - i * 72;
      ellipse(ctx, 884 + Math.sin(0.6 + (884 - y) / 430 * 4.2) * 30 + (i % 2 ? 20 : -20), y,
        24, 10, i % 2 ? 0.6 : -0.6, '#37d18c');
    }
  }
}

function coralFan(ctx, mutated) {
  const base = mutated ? '#9b5de5' : '#f15bb5';
  const light = mutated ? '#c39bf2' : '#ff8fc7';
  ctx.save();
  ctx.translate(150, 720);
  for (let i = -6; i <= 6; i++) {
    const ang = i * 0.16;
    const len = 150 - Math.abs(i) * 11;
    stroke(ctx, [[0, 0], [Math.sin(ang) * len, -Math.cos(ang) * len]], 5, base);
  }
  for (let ring = 1; ring <= 4; ring++) {
    ctx.beginPath();
    ctx.arc(0, 0, ring * 34, Math.PI * 1.18, Math.PI * 1.82);
    ctx.lineWidth = 3;
    ctx.strokeStyle = light;
    ctx.stroke();
  }
  ctx.restore();
  // Staghorn beside it, always the same.
  const branch = (x, y, ang, len, w) => {
    if (len < 16) return;
    const x2 = x + Math.sin(ang) * len;
    const y2 = y - Math.cos(ang) * len;
    stroke(ctx, [[x, y], [x2, y2]], w, '#ff9f5a');
    branch(x2, y2, ang - 0.42, len * 0.72, w * 0.75);
    branch(x2, y2, ang + 0.38, len * 0.7, w * 0.75);
  };
  branch(238, 856, 0.1, 74, 11);
  branch(700, 858, -0.15, 62, 10);
}

function anemoneAndClown(ctx, t, mutated) {
  const x = 262, y = 776;
  ellipse(ctx, x, y + 34, 66, 30, 0, '#7b4b94');
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI - Math.PI;
    const sway = Math.sin(t / 500 + i) * 6;
    strand(ctx, x + Math.cos(a) * 48, y + 26 + Math.sin(a) * 12, 52, 10, 7,
      i % 2 ? '#c77dff' : '#e0aaff', i + sway / 12);
  }
  // The clownfish either darts out of the anemone or hides inside it.
  if (!mutated) {
    fish(ctx, x + 6, y - 26, 34, 1, '#ff8500', '#ffffff');
  } else {
    fish(ctx, x + 44, y + 6, 26, 1, '#ff8500', '#ffffff');
  }
}

function fish(ctx, x, y, size, dir, body, stripe) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  poly(ctx, [[-size * 0.7, 0], [-size * 1.25, -size * 0.55], [-size * 1.25, size * 0.55]], body);
  ellipse(ctx, 0, 0, size, size * 0.52, 0, body);
  if (stripe) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, size, size * 0.52, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = stripe;
    ctx.fillRect(size * 0.18, -size * 0.6, size * 0.3, size * 1.2);
    ctx.fillRect(-size * 0.62, -size * 0.6, size * 0.22, size * 1.2);
    ctx.restore();
  }
  circle(ctx, size * 0.55, -size * 0.12, size * 0.11, '#10222b');
  circle(ctx, size * 0.58, -size * 0.16, size * 0.045, '#ffffff');
  poly(ctx, [[-size * 0.1, size * 0.3], [size * 0.25, size * 0.72], [size * 0.42, size * 0.28]], 'rgba(0,0,0,0.16)');
  ctx.restore();
}

function school(ctx, t, mutated) {
  const bob = Math.sin(t / 700) * 7;
  const spots = [
    [372, 356], [430, 330], [492, 352], [398, 420], [452, 408], [516, 424], [470, 468],
  ];
  spots.forEach(([x, y], i) => {
    const isOdd = i === 4;
    const colour = isOdd && mutated ? '#ffd166' : '#4cc9f0';
    fish(ctx, x + Math.sin(t / 900 + i * 2) * 6, y + bob + (i % 3) * 4, 30, 1, colour, '#e8fbff');
  });
}

function turtle(ctx, t, mutated) {
  const x = 618, y = 268 + Math.sin(t / 1100) * 8;
  // Flippers.
  ellipse(ctx, x - 78, y + 34, 44, 17, 0.7, '#3d9970');
  ellipse(ctx, x + 66, y + 40, 40, 15, -0.6, '#3d9970');
  ellipse(ctx, x + 84, y - 26, 38, 14, -0.9, '#46ad7e');
  // Shell.
  ellipse(ctx, x, y, 96, 66, -0.08, '#2e7d5b');
  ellipse(ctx, x, y - 6, 82, 54, -0.08, '#3fa873');
  const spots = mutated
    ? [[-38, -22], [6, -34], [44, -14], [-16, 8], [30, 16]]
    : [[-44, -16], [-6, -36], [36, -24], [-24, 14], [16, 4], [52, 12]];
  for (const [dx, dy] of spots) {
    poly(ctx, [[x + dx, y + dy - 15], [x + dx + 15, y + dy - 5], [x + dx + 11, y + dy + 13],
      [x + dx - 11, y + dy + 13], [x + dx - 15, y + dy - 5]], '#256b4a');
  }
  // Head.
  circle(ctx, x - 112, y - 12, 27, '#46ad7e');
  circle(ctx, x - 122, y - 18, 5, '#10222b');
  ctx.beginPath();
  ctx.arc(x - 118, y - 2, 10, 0.2, 1.5);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#256b4a';
  ctx.stroke();
}

function diver(ctx, t, flagMutated, bubbleMutated) {
  const x = 238, y = 330 + Math.sin(t / 900) * 9;
  // Bubble trail rising from the regulator.
  const bubbles = bubbleMutated ? 4 : 9;
  for (let i = 0; i < bubbles; i++) {
    const by = y - 66 - i * 30 - ((t / 22 + i * 37) % 26);
    const bx = x - 62 + Math.sin(i * 1.7 + t / 600) * 13;
    ctx.beginPath();
    ctx.arc(bx, by, 5 + (i % 3) * 3.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220,245,255,0.28)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(230,250,255,0.75)';
    ctx.stroke();
  }
  // Legs with fins, trailing to the right.
  stroke(ctx, [[x + 44, y + 16], [x + 118, y + 40]], 21, '#173f5f');
  stroke(ctx, [[x + 40, y + 30], [x + 108, y + 74]], 21, '#1d4e73');
  poly(ctx, [[x + 112, y + 30], [x + 166, y + 22], [x + 160, y + 52], [x + 116, y + 52]], '#ffd166');
  poly(ctx, [[x + 102, y + 64], [x + 152, y + 72], [x + 140, y + 98], [x + 100, y + 86]], '#f4b942');
  // Torso and tank.
  stroke(ctx, [[x - 40, y - 6], [x + 52, y + 22]], 40, '#20639e');
  stroke(ctx, [[x - 26, y - 30], [x + 40, y - 6]], 25, '#c0c8ce');
  stroke(ctx, [[x - 26, y - 30], [x + 40, y - 6]], 9, '#e8eef2');
  // Arm holding the little survey flag.
  stroke(ctx, [[x - 22, y + 8], [x - 64, y + 52]], 17, '#20639e');
  stroke(ctx, [[x - 64, y + 52], [x - 58, y - 44]], 6, '#8a6524');
  const flag = flagMutated ? '#06d6a0' : '#ef476f';
  poly(ctx, [[x - 58, y - 44], [x + 6, y - 30], [x - 56, y - 12]], flag);
  poly(ctx, [[x - 58, y - 36], [x - 16, y - 27], [x - 57, y - 19]], 'rgba(255,255,255,0.85)');
  // Head, mask, snorkel of bubbles aside.
  circle(ctx, x - 58, y - 16, 27, '#f2c49b');
  ellipse(ctx, x - 66, y - 20, 24, 15, -0.15, '#123a4d');
  ellipse(ctx, x - 72, y - 22, 15, 10, -0.15, '#9fdcf2');
  stroke(ctx, [[x - 44, y - 38], [x - 30, y - 66]], 7, '#ef476f');
}

function jellyfish(ctx, t, mutated) {
  const draw = (x, y, s, colour, glow) => {
    const pulse = 1 + Math.sin(t / 620 + x) * 0.06;
    if (glow) {
      const g = ctx.createRadialGradient(x, y, 4, x, y, 120 * s);
      g.addColorStop(0, 'rgba(255,190,240,0.5)');
      g.addColorStop(1, 'rgba(255,190,240,0)');
      ctx.fillStyle = g;
      circle(ctx, x, y, 120 * s, g);
    }
    ctx.beginPath();
    ctx.ellipse(x, y, 52 * s * pulse, 44 * s, 0, Math.PI, 0);
    ctx.quadraticCurveTo(x + 30 * s, y + 20 * s, x, y + 14 * s);
    ctx.quadraticCurveTo(x - 30 * s, y + 20 * s, x - 52 * s * pulse, y);
    ctx.fillStyle = colour;
    ctx.fill();
    ellipse(ctx, x - 16 * s, y - 20 * s, 15 * s, 9 * s, -0.5, 'rgba(255,255,255,0.55)');
    for (let i = 0; i < 6; i++) {
      strand(ctx, x - 40 * s + i * 16 * s, y + 14 * s, -104 * s, 13 * s, 5.5 * s,
        colour, i * 1.4 + t / 800);
    }
  };
  draw(826, 320 + Math.sin(t / 1000) * 12, 1, 'rgba(255,140,220,0.82)', !mutated);
  draw(120, 210 + Math.cos(t / 1200) * 10, 0.62, 'rgba(150,200,255,0.75)', false);
}

function stingray(ctx, t, mutated) {
  if (mutated) return; // starboard water is empty where the ray glides
  const x = 700, y = 470 + Math.sin(t / 1300) * 10;
  const flap = Math.sin(t / 480) * 16;
  poly(ctx, [[x - 118, y + flap], [x - 30, y - 34], [x + 66, y - 26], [x + 122, y + flap * 0.7],
    [x + 40, y + 30], [x - 44, y + 32]], '#5b7d99');
  ellipse(ctx, x + 6, y - 4, 52, 24, 0, '#6d90ab');
  stroke(ctx, [[x + 66, y + 8], [x + 196, y + 44 + flap]], 6, '#4a6a84');
  circle(ctx, x - 52, y - 14, 5, '#10222b');
  circle(ctx, x - 34, y - 18, 5, '#10222b');
  for (const [dx, dy] of [[-8, 4], [22, -8], [40, 10]]) circle(ctx, x + dx, y + dy, 5, 'rgba(255,255,255,0.5)');
}

function seahorse(ctx, t, mutated) {
  const x = 392, y = 612 + Math.sin(t / 800) * 7;
  const body = mutated ? '#b388eb' : '#ffb703';
  const belly = mutated ? '#d3b8f5' : '#ffd166';
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(6, -66);
  ctx.bezierCurveTo(38, -40, 34, 6, 14, 40);
  ctx.bezierCurveTo(0, 66, -34, 74, -40, 48);
  ctx.bezierCurveTo(-44, 28, -18, 24, -14, 40);
  ctx.lineWidth = 25;
  ctx.strokeStyle = body;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14, -52);
  ctx.bezierCurveTo(34, -28, 30, 8, 16, 34);
  ctx.lineWidth = 11;
  ctx.strokeStyle = belly;
  ctx.stroke();
  // Head with coronet and snout.
  circle(ctx, 2, -74, 19, body);
  poly(ctx, [[14, -82], [52, -72], [14, -62]], body);
  for (let i = 0; i < 4; i++) {
    poly(ctx, [[-12 + i * 8, -88], [-8 + i * 8, -108], [-2 + i * 8, -88]], body);
  }
  circle(ctx, 8, -78, 4.5, '#10222b');
  // Dorsal fin, fluttering.
  const flutter = Math.sin(t / 90) * 6;
  ellipse(ctx, -24, -16 + flutter * 0.3, 22, 11, -0.7, 'rgba(255,255,255,0.55)');
  ctx.restore();
}

function octopus(ctx, mutated) {
  const x = 452, y = 806;
  const skin = mutated ? '#e07a5f' : '#9d4edd';
  const light = mutated ? '#eda58c' : '#c77dff';
  for (let i = 0; i < 6; i++) {
    const dx = -58 + i * 23;
    strand(ctx, x + dx, y + 58, -52 - (i % 2) * 16, 15, 15, skin, i * 1.9);
    circle(ctx, x + dx + Math.sin(i * 1.9 + 4.2) * 13, y + 4 - (i % 2) * 16, 7, light);
  }
  ctx.beginPath();
  ctx.ellipse(x, y, 62, 58, 0, Math.PI, 0);
  ctx.quadraticCurveTo(x + 62, y + 42, x, y + 40);
  ctx.quadraticCurveTo(x - 62, y + 42, x - 62, y);
  ctx.fillStyle = skin;
  ctx.fill();
  ellipse(ctx, x - 20, y - 34, 20, 12, -0.5, 'rgba(255,255,255,0.35)');
  circle(ctx, x - 22, y - 6, 9, '#ffffff');
  circle(ctx, x + 22, y - 6, 9, '#ffffff');
  circle(ctx, x - 22, y - 5, 4.5, '#10222b');
  circle(ctx, x + 22, y - 5, 4.5, '#10222b');
  ctx.beginPath();
  ctx.arc(x, y + 12, 13, 0.25, Math.PI - 0.25);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.stroke();
}

function chest(ctx, mutated) {
  const x = 742, y = 856;
  // Body.
  ctx.fillStyle = '#7a4a21';
  ctx.fillRect(x - 86, y - 34, 172, 78);
  ctx.fillStyle = '#8d5a2b';
  ctx.fillRect(x - 86, y - 34, 172, 16);
  for (const dx of [-86, -30, 26]) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x + dx, y - 34, 4, 78);
  }
  // Iron bands and lock plate.
  ctx.fillStyle = '#3d4750';
  ctx.fillRect(x - 86, y + 30, 172, 12);
  ctx.fillRect(x - 12, y - 40, 24, 84);
  circle(ctx, x, y - 2, 15, '#c9973f');
  circle(ctx, x, y - 6, 5, '#5e430f');
  ctx.fillRect(x - 3, y - 4, 6, 13);
  if (!mutated) {
    // Lid thrown open, coins spilling light.
    ctx.save();
    ctx.translate(x - 86, y - 34);
    ctx.rotate(-1.92);
    ctx.fillStyle = '#8d5a2b';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(86, -58, 172, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3d4750';
    ctx.fillRect(74, -40, 24, 40);
    ctx.restore();
    const g = ctx.createRadialGradient(x, y - 40, 6, x, y - 40, 130);
    g.addColorStop(0, 'rgba(255,220,130,0.55)');
    g.addColorStop(1, 'rgba(255,220,130,0)');
    circle(ctx, x, y - 40, 130, g);
    const rand = rng(99);
    for (let i = 0; i < 22; i++) {
      circle(ctx, x - 70 + rand() * 140, y - 44 + rand() * 16, 8 + rand() * 5, '#ffd166');
      circle(ctx, x - 70 + rand() * 140, y - 46 + rand() * 16, 4, '#ffe9a8');
    }
  } else {
    // Lid shut tight.
    ctx.fillStyle = '#8d5a2b';
    ctx.beginPath();
    ctx.moveTo(x - 86, y - 34);
    ctx.quadraticCurveTo(x, y - 96, x + 86, y - 34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3d4750';
    ctx.fillRect(x - 12, y - 78, 24, 44);
  }
  // Spilled coins on the sand either way.
  for (const [dx, dy] of [[-104, 52], [-82, 60], [96, 56], [116, 48]]) {
    circle(ctx, x + dx, y + dy, 9, '#ffd166');
    circle(ctx, x + dx - 2, y + dy - 2, 4, '#ffe9a8');
  }
}

function anchor(ctx, mutated) {
  const x = 128, y = 852;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.32);
  stroke(ctx, [[0, -104], [0, 44]], 15, '#54626c');
  stroke(ctx, [[-44, -78], [44, -78]], 12, '#54626c');
  ctx.beginPath();
  ctx.arc(0, -122, 20, 0, Math.PI * 2);
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#54626c';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -6, 74, Math.PI * 0.12, Math.PI * 0.88);
  ctx.lineWidth = 15;
  ctx.stroke();
  poly(ctx, [[-76, 22], [-44, 6], [-52, 44]], '#54626c');
  poly(ctx, [[76, 22], [44, 6], [52, 44]], '#54626c');
  ctx.restore();
  if (!mutated) {
    // Rope still tied, snaking up out of frame.
    strand(ctx, x + 38, y - 128, 190, 30, 8, '#c8a869', 2.2);
    strand(ctx, x + 38, y - 128, 190, 30, 3, '#a68a54', 2.2);
  }
}

function starfish(ctx, x, y, s, colour, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? s * 0.48 : s;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    circle(ctx, Math.cos(a) * s * 0.55, Math.sin(a) * s * 0.55, s * 0.09, 'rgba(255,255,255,0.65)');
  }
  circle(ctx, 0, 0, s * 0.13, 'rgba(255,255,255,0.65)');
  ctx.restore();
}

function clam(ctx, mutated) {
  const x = 512, y = 896;
  // Lower shell.
  ctx.beginPath();
  ctx.ellipse(x, y, 74, 42, 0, 0, Math.PI);
  ctx.fillStyle = '#b583c9';
  ctx.fill();
  // Upper shell, gaping.
  ctx.save();
  ctx.translate(x - 66, y - 6);
  ctx.rotate(-0.62);
  ctx.beginPath();
  ctx.ellipse(66, 0, 74, 42, 0, Math.PI, 0);
  ctx.fillStyle = '#cda0dd';
  ctx.fill();
  ctx.restore();
  ellipse(ctx, x, y - 8, 56, 24, 0, '#f3d9e8');
  if (!mutated) {
    const g = ctx.createRadialGradient(x - 8, y - 30, 2, x, y - 22, 30);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, '#f6e7f4');
    g.addColorStop(1, '#c9a8c4');
    circle(ctx, x, y - 22, 21, g);
    circle(ctx, x - 8, y - 30, 6, 'rgba(255,255,255,0.95)');
  }
  for (let i = 0; i < 7; i++) {
    stroke(ctx, [[x - 60 + i * 20, y + 34], [x - 52 + i * 18, y + 4]], 3, 'rgba(90,50,110,0.35)');
  }
}

function crab(ctx, t, mutated) {
  const x = 610, y = 916;
  for (let i = 0; i < 3; i++) {
    stroke(ctx, [[x - 34, y + 6 + i * 8], [x - 74, y + 22 + i * 9]], 8, '#d64533');
    stroke(ctx, [[x + 34, y + 6 + i * 8], [x + 74, y + 22 + i * 9]], 8, '#d64533');
  }
  ellipse(ctx, x, y, 52, 34, 0, '#e4572e');
  ellipse(ctx, x, y - 8, 40, 24, 0, '#f0714a');
  // Eye stalks.
  stroke(ctx, [[x - 14, y - 26], [x - 18, y - 48]], 6, '#d64533');
  stroke(ctx, [[x + 14, y - 26], [x + 18, y - 48]], 6, '#d64533');
  circle(ctx, x - 18, y - 52, 8, '#ffffff');
  circle(ctx, x + 18, y - 52, 8, '#ffffff');
  circle(ctx, x - 18, y - 52, 3.6, '#10222b');
  circle(ctx, x + 18, y - 52, 3.6, '#10222b');
  // Left claw rests; the right one waves — or doesn't.
  const claw = (cx, cy, s, flip) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(flip, 1);
    ctx.beginPath();
    ctx.ellipse(0, 0, 26 * s, 19 * s, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = '#e4572e';
    ctx.fill();
    poly(ctx, [[8 * s, -14 * s], [34 * s, -30 * s], [20 * s, -2 * s]], '#f0714a');
    ctx.restore();
  };
  stroke(ctx, [[x - 44, y - 6], [x - 78, y - 22]], 11, '#d64533');
  claw(x - 92, y - 30, 1, -1);
  if (!mutated) {
    const wave = Math.sin(t / 380) * 9;
    stroke(ctx, [[x + 44, y - 10], [x + 72, y - 52 + wave]], 11, '#d64533');
    claw(x + 84, y - 68 + wave, 1.12, 1);
  } else {
    stroke(ctx, [[x + 44, y - 6], [x + 78, y - 20]], 11, '#d64533');
    claw(x + 92, y - 28, 1, 1);
  }
}

function spiralShell(ctx, mutated) {
  const x = 856, y = 896;
  const base = mutated ? '#7fd1c0' : '#ffb4a2';
  const band = mutated ? '#4fae9c' : '#e5989b';
  circle(ctx, x, y, 40, base);
  circle(ctx, x + 14, y - 12, 29, base);
  circle(ctx, x + 24, y - 26, 19, base);
  ctx.beginPath();
  ctx.arc(x, y, 40, 0.4, 2.4);
  ctx.lineWidth = 9;
  ctx.strokeStyle = band;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 14, y - 12, 29, 0.4, 2.4);
  ctx.lineWidth = 7;
  ctx.stroke();
  ellipse(ctx, x - 26, y + 16, 17, 24, 0.5, '#fff1e6');
  ellipse(ctx, x - 26, y + 16, 10, 16, 0.5, '#e5989b');
}

function plankton(ctx, t) {
  const rand = rng(2024);
  ctx.fillStyle = 'rgba(220,250,255,0.5)';
  for (let i = 0; i < 70; i++) {
    const x = (rand() * 1000 + Math.sin(t / 2400 + i) * 9 + 1000) % 1000;
    const y = (rand() * 820 + ((t / 90 + i * 53) % 60)) % 840;
    circle(ctx, x, y, 1.6 + rand() * 2.4, 'rgba(220,250,255,0.45)');
  }
}

function foreground(ctx) {
  // Soft vignette so the circular glass feels deep.
  const g = ctx.createRadialGradient(500, 470, 320, 500, 500, 720);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(2,24,36,0.42)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SCENE, SCENE);
  // A lazy bubble column at the right glass.
  const rand = rng(55);
  for (let i = 0; i < 8; i++) {
    const x = 946 + rand() * 30;
    const y = 140 + rand() * 620;
    ctx.beginPath();
    ctx.arc(x, y, 4 + rand() * 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220,245,255,0.20)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(230,250,255,0.55)';
    ctx.stroke();
  }
}

// Draw the whole reef. `mutated` is the set of difference ids flipped in this
// panel (empty for port side, the dive's picks for starboard). `t` is the
// animation clock in ms; pass a fixed t for a still frame.
export function drawReef(ctx, mutated, t) {
  const has = (id) => mutated.has(id);
  water(ctx, t);
  mastFlag(ctx, has('mast-flag'));
  jellyfish(ctx, t, has('jelly-glow'));
  stingray(ctx, t, has('ray-shadow'));
  turtle(ctx, t, has('turtle-spots'));
  school(ctx, t, has('school-fish'));
  diver(ctx, t, has('diver-flag'), has('bubble-trail'));
  sand(ctx);
  rocks(ctx);
  kelp(ctx, t, has('kelp-frond'));
  coralFan(ctx, has('coral-fan'));
  anemoneAndClown(ctx, t, has('clownfish'));
  seahorse(ctx, t, has('seahorse'));
  octopus(ctx, has('octopus'));
  anchor(ctx, has('anchor-rope'));
  chest(ctx, has('chest-lid'));
  clam(ctx, has('clam-pearl'));
  crab(ctx, t, has('crab-claw'));
  spiralShell(ctx, has('shell-spiral'));
  if (!has('starfish')) starfish(ctx, 318, 896, 44, '#ff8c42', 0.3);
  starfish(ctx, 452, 938, 30, '#c77dff', 1.1);
  starfish(ctx, 168, 946, 26, '#ffd166', 0.7);
  plankton(ctx, t);
  foreground(ctx);
}
