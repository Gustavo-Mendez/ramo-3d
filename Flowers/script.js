const canvas = document.getElementById("scene");
const gl = canvas.getContext("webgl", { antialias: true, alpha: false });

if (!gl) {
  alert("Tu navegador no soporta WebGL.");
}

// --- Utilidades matemáticas y aleatorias ---
let seed = 202607;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale3(v, s) {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function makeBasisFromAxis(axisVec) {
  const z = normalize3(axisVec);
  const upRef = Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x = normalize3(cross3(upRef, z));
  const y = cross3(z, x);
  return { x, y, z };
}

function toWorld(basis, origin, localPt) {
  return [
    origin[0] + basis.x[0] * localPt[0] + basis.y[0] * localPt[1] + basis.z[0] * localPt[2],
    origin[1] + basis.x[1] * localPt[0] + basis.y[1] * localPt[1] + basis.z[1] * localPt[2],
    origin[2] + basis.x[2] * localPt[0] + basis.y[2] * localPt[1] + basis.z[2] * localPt[2],
  ];
}

// --- Buffers de geometría ---
const meshPositions = [];
const meshColors = [];

const pointPositions = [];
const pointColors = [];
const pointSizes = [];

const linePositions = [];
const lineColors = [];

const surfSamples = [];
const lightDir = normalize3([0.35, 0.65, 0.85]);

function shadeColor(baseCol, normal) {
  const n = normalize3(normal);
  const diff = Math.abs(dot3(n, lightDir));
  const rim = Math.pow(1.0 - diff, 2.0) * 0.24;
  const light = 0.56 + 0.64 * diff;
  return [
    Math.min(1.0, baseCol[0] * light + rim * 0.8),
    Math.min(1.0, baseCol[1] * light + rim * 0.4),
    Math.min(1.0, baseCol[2] * light + rim * 0.7),
    baseCol[3] ?? 1.0,
  ];
}

function pushTri(p0, p1, p2, c0, c1, c2) {
  const e1 = sub3(p1, p0);
  const e2 = sub3(p2, p0);
  const norm = cross3(e1, e2);

  const sc0 = shadeColor(c0, norm);
  const sc1 = shadeColor(c1, norm);
  const sc2 = shadeColor(c2, norm);

  meshPositions.push(
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2]
  );
  meshColors.push(
    sc0[0], sc0[1], sc0[2], sc0[3],
    sc1[0], sc1[1], sc1[2], sc1[3],
    sc2[0], sc2[1], sc2[2], sc2[3]
  );
}

function pushQuad(p00, p10, p11, p01, c00, c10, c11, c01) {
  pushTri(p00, p10, p11, c00, c10, c11);
  pushTri(p00, p11, p01, c00, c11, c01);
}

function pushPoint(pos, col, size = 2.2) {
  pointPositions.push(pos[0], pos[1], pos[2]);
  pointColors.push(col[0], col[1], col[2], col[3] ?? 1.0);
  pointSizes.push(size);
}

function pushLine(a, b, colA, colB = colA) {
  linePositions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  lineColors.push(
    colA[0], colA[1], colA[2], colA[3] ?? 0.25,
    colB[0], colB[1], colB[2], colB[3] ?? 0.25
  );
}

// --- Constructores ---
function addStem(startPos, endPos, radius = 0.022, segments = 24, bend = 0.05) {
  const dir = sub3(endPos, startPos);
  const basis = makeBasisFromAxis(dir);
  const radialSegs = 10;
  const rings = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const wave = Math.sin(t * Math.PI) * bend;
    const center = [
      startPos[0] + dir[0] * t + basis.x[0] * wave,
      startPos[1] + dir[1] * t + basis.y[1] * wave,
      startPos[2] + dir[2] * t,
    ];
    const ring = [];
    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const r = radius * (1.0 - 0.15 * t);
      const p = [
        center[0] + (basis.x[0] * Math.cos(ang) + basis.y[0] * Math.sin(ang)) * r,
        center[1] + (basis.x[1] * Math.cos(ang) + basis.y[1] * Math.sin(ang)) * r,
        center[2] + (basis.x[2] * Math.cos(ang) + basis.y[2] * Math.sin(ang)) * r,
      ];
      const col = [0.15 + 0.16 * t, 0.56 + 0.22 * t, 0.13 + 0.05 * t, 1.0];
      ring.push({ p, col });
      if (i % 3 === 0 && j % 2 === 0 && rand() < 0.22) surfSamples.push(p);
    }
    rings.push(ring);
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = rings[i][j];
      const b = rings[i][j + 1];
      const c = rings[i + 1][j + 1];
      const d = rings[i + 1][j];
      pushQuad(a.p, b.p, c.p, d.p, a.col, b.col, c.col, d.col);
    }
  }
}

function addLeaf(origin, dir, length = 1.0, width = 0.28, wilt = 0.15) {
  const basis = makeBasisFromAxis(dir);
  const stepsU = 28;
  const stepsV = 12;
  const grid = [];

  for (let i = 0; i <= stepsU; i++) {
    const u = i / stepsU;
    const env = Math.sin(Math.pow(u, 0.68) * Math.PI) * width;
    const droop = -wilt * u * u * 0.65 + Math.sin(u * Math.PI) * 0.12;
    const row = [];

    for (let j = -stepsV; j <= stepsV; j++) {
      const v = j / stepsV;
      const absV = Math.abs(v);
      const midRib = Math.exp(-absV * 5.0) * 0.025;
      const localPt = [v * env, droop - midRib, u * length];
      const worldPt = toWorld(basis, origin, localPt);

      const vein = Math.exp(-absV * 6.0);
      const col = [
        0.11 + 0.32 * vein + 0.12 * u,
        0.50 + 0.36 * vein + 0.12 * (1.0 - absV),
        0.10 + 0.10 * vein,
        1.0,
      ];

      row.push({ p: worldPt, col });

      if (rand() < 0.25) {
        pushPoint(worldPt, [col[0] * 1.1, col[1] * 1.1, col[2] * 1.1, 0.75], 1.8);
      }
      if (absV > 0.9 && rand() < 0.42) {
        const fuzzEnd = toWorld(basis, origin, [
          localPt[0] + Math.sign(v) * (0.02 + rand() * 0.04),
          localPt[1] + (rand() - 0.5) * 0.025,
          localPt[2] + (rand() - 0.5) * 0.025,
        ]);
        pushLine(worldPt, fuzzEnd, [0.75, 0.96, 0.68, 0.28], [0.85, 1.0, 0.85, 0.02]);
      }

      if (rand() < 0.09) surfSamples.push(worldPt);
    }
    grid.push(row);
  }

  for (let i = 0; i < stepsU; i++) {
    for (let j = 0; j < grid[i].length - 1; j++) {
      const a = grid[i][j];
      const b = grid[i][j + 1];
      const c = grid[i + 1][j + 1];
      const d = grid[i + 1][j];
      pushQuad(a.p, b.p, c.p, d.p, a.col, b.col, c.col, d.col);
    }
  }
}

function addPetal(origin, basis, length, width, curl, wiltFactor, speckleDensity, hueShift = 0.0) {
  const uSteps = 36;
  const vSteps = 16;
  const grid = [];

  for (let i = 0; i <= uSteps; i++) {
    const u = i / uSteps;
    const wProfile =
      Math.sin(Math.pow(u, 0.62) * Math.PI) *
      width *
      (0.28 + 0.78 * Math.sin(u * Math.PI * 0.85));
    const zCurve = Math.sin(u * Math.PI * 0.72) * length * 0.66 + Math.pow(u, 2.0) * length * 0.34;
    const yLift =
      Math.sin(u * Math.PI * 0.85) * 0.22 -
      Math.pow(Math.max(0, u - 0.5), 2.1) * curl -
      wiltFactor * Math.pow(u, 1.75) * 0.42;

    const row = [];

    for (let j = -vSteps; j <= vSteps; j++) {
      const v = j / vSteps;
      const absV = Math.abs(v);

      const groove = -Math.exp(-absV * 5.5) * 0.04 * Math.sin(u * Math.PI);
      const ruffle = Math.sin(u * 18.0) * 0.012 * Math.pow(absV, 2.0);
      const localPt = [
        v * wProfile,
        yLift + groove + ruffle - Math.pow(absV, 2.2) * 0.055 * u,
        zCurve,
      ];
      const worldPt = toWorld(basis, origin, localPt);

      const throatGlow = Math.exp(-Math.pow(v * 2.1, 2.0)) * Math.exp(-u * 2.9);
      const midStreak = Math.exp(-Math.pow(v * 4.5, 2.0)) * Math.exp(-u * 1.6) * 0.42;
      const edgeRim = Math.pow(absV, 3.2) * 0.32;

      // Ligera variación por flor (fucsia, carmesí o magenta violáceo)
      let r = 0.95 - 0.14 * u + edgeRim - Math.max(0, hueShift) * 0.12;
      let g = 0.06 + 0.12 * Math.sin(u * Math.PI) + edgeRim * 0.8;
      let b = 0.40 + 0.22 * (1.0 - u) + edgeRim * 0.9 + Math.max(0, hueShift) * 0.24;

      const yellowMix = Math.min(1.0, throatGlow + midStreak);
      r = r * (1.0 - yellowMix) + 0.88 * yellowMix;
      g = g * (1.0 - yellowMix) + 0.96 * yellowMix;
      b = b * (1.0 - yellowMix) + 0.10 * yellowMix;

      if (wiltFactor > 0.3) {
        r = r * 0.72 + 0.12;
        g = g * 0.65 + 0.08;
        b = b * 0.48;
      }

      const col = [Math.min(1.0, Math.max(0.0, r)), Math.min(1.0, Math.max(0.0, g)), Math.min(1.0, Math.max(0.0, b)), 1.0];
      row.push({ p: worldPt, col });

      const isSpeckle = u > 0.14 && u < 0.76 && absV < 0.82 && rand() < speckleDensity;
      if (isSpeckle) {
        const dotPos = toWorld(basis, origin, [localPt[0], localPt[1] + 0.004, localPt[2]]);
        pushPoint(dotPos, [0.22, 0.01, 0.10, 0.94], 2.8);
      } else if (rand() < 0.18) {
        pushPoint(worldPt, [col[0], col[1], col[2], 0.72], 1.8);
      }

      if (absV > 0.92 && rand() < 0.52) {
        const fuzzOut = toWorld(basis, origin, [
          localPt[0] + Math.sign(v) * (0.02 + rand() * 0.045),
          localPt[1] + (rand() - 0.5) * 0.03,
          localPt[2] + (rand() - 0.5) * 0.03,
        ]);
        pushLine(worldPt, fuzzOut, [1.0, 0.82, 0.95, 0.3], [1.0, 0.95, 0.99, 0.02]);
      }

      if (rand() < 0.09) {
        surfSamples.push(worldPt);
      }
    }
    grid.push(row);
  }

  for (let i = 0; i < uSteps; i++) {
    for (let j = 0; j < grid[i].length - 1; j++) {
      const a = grid[i][j];
      const b = grid[i][j + 1];
      const c = grid[i + 1][j + 1];
      const d = grid[i + 1][j];
      pushQuad(a.p, b.p, c.p, d.p, a.col, b.col, c.col, d.col);
    }
  }
}

function addStamen(origin, basis, length, angleX, angleY, wiltFactor = 0.0) {
  const steps = 20;
  let prev = origin;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const droop = wiltFactor * t * t * 0.3;
    const localPt = [
      Math.sin(angleY) * length * t,
      Math.sin(angleX) * length * t - droop + Math.sin(t * Math.PI) * 0.06,
      Math.cos(angleX) * Math.cos(angleY) * length * t,
    ];
    const curr = toWorld(basis, origin, localPt);
    const col = [0.55 + 0.35 * t, 0.88 - 0.15 * t, 0.15, 0.95];
    pushLine(prev, curr, col);
    pushPoint(curr, col, 2.0);
    prev = curr;
  }

  for (let k = 0; k < 24; k++) {
    const jitter = [
      (rand() - 0.5) * 0.05,
      (rand() - 0.5) * 0.03,
      (rand() - 0.5) * 0.05,
    ];
    pushPoint(add3(prev, jitter), [0.98, 0.48, 0.06, 0.95], 2.7);
  }
}

function addLily(center, aimDir, scale = 1.0, opts = {}) {
  const wiltFactor = opts.wilt ? 0.85 : 0.0;
  const speckleDensity = opts.wilt ? 0.025 : 0.072;
  const hueShift = opts.hueShift ?? 0.0;
  const basis = makeBasisFromAxis(aimDir);

  const petalCount = 6;
  for (let p = 0; p < petalCount; p++) {
    const theta = (p / petalCount) * Math.PI * 2 + (p % 2 === 0 ? 0.1 : -0.08);
    const layerTilt = p % 2 === 0 ? 0.64 : 0.48;

    const dirLocal = [
      Math.cos(theta) * Math.sin(layerTilt),
      Math.sin(theta) * Math.sin(layerTilt) - wiltFactor * 0.25,
      Math.cos(layerTilt),
    ];
    const petalWorldDir = normalize3(
      add3(
        add3(scale3(basis.x, dirLocal[0]), scale3(basis.y, dirLocal[1])),
        scale3(basis.z, dirLocal[2])
      )
    );
    const petalBasis = makeBasisFromAxis(petalWorldDir);

    addPetal(
      center,
      petalBasis,
      (0.84 + rand() * 0.12) * scale,
      (0.33 + rand() * 0.04) * scale,
      0.54 * scale,
      wiltFactor,
      speckleDensity,
      hueShift
    );
  }

  addStamen(center, basis, 0.48 * scale, 0.05, 0.0, wiltFactor);
  for (let s = 0; s < 6; s++) {
    const ang = (s / 6) * Math.PI * 2 + 0.3;
    addStamen(
      center,
      basis,
      (0.42 + rand() * 0.06) * scale,
      Math.sin(ang) * 0.34,
      Math.cos(ang) * 0.34,
      wiltFactor
    );
  }
}

function addBud(center, aimDir, scale = 0.55) {
  const basis = makeBasisFromAxis(aimDir);
  const stepsU = 22;
  const stepsV = 12;

  for (let p = 0; p < 3; p++) {
    const rot = (p / 3) * Math.PI * 2;
    const grid = [];
    for (let i = 0; i <= stepsU; i++) {
      const u = i / stepsU;
      const bulge = Math.sin(u * Math.PI) * 0.16 * scale;
      const row = [];
      for (let j = -stepsV; j <= stepsV; j++) {
        const v = j / stepsV;
        const localPt = [
          Math.cos(rot) * v * bulge + Math.sin(rot) * Math.sin(u * Math.PI) * 0.065 * scale,
          Math.sin(rot) * v * bulge + Math.cos(rot) * Math.sin(u * Math.PI) * 0.065 * scale,
          u * 0.55 * scale,
        ];
        const worldPt = toWorld(basis, center, localPt);
        const pinkTip = Math.max(0, (u - 0.45) / 0.55);
        const col = [
          0.32 * (1 - pinkTip) + 0.94 * pinkTip,
          0.76 * (1 - pinkTip) + 0.16 * pinkTip,
          0.16 * (1 - pinkTip) + 0.48 * pinkTip,
          1.0,
        ];
        row.push({ p: worldPt, col });
        if (rand() < 0.08) surfSamples.push(worldPt);
      }
      grid.push(row);
    }

    for (let i = 0; i < stepsU; i++) {
      for (let j = 0; j < grid[i].length - 1; j++) {
        const a = grid[i][j];
        const b = grid[i][j + 1];
        const c = grid[i + 1][j + 1];
        const d = grid[i + 1][j];
        pushQuad(a.p, b.p, c.p, d.p, a.col, b.col, c.col, d.col);
      }
    }
  }
}

// --- Composición tipo ramo ---
function buildScene() {
  const root = [0.0, -1.75, -0.35];

  // 7 lirios distribuidos como un ramo con profundidad y volumen
  const bouquetFlowers = [
    { c: [-0.68, 0.58, 0.05], a: [-0.52, 0.32, 0.79], L: 0.88, hueShift: -0.15 },
    { c: [0.02, 0.88, 0.22],  a: [-0.04, 0.42, 0.90], L: 0.96, hueShift: 0.05 },
    { c: [0.72, 0.52, 0.08],  a: [0.54, 0.28, 0.79],  L: 0.90, hueShift: 0.25 },
    { c: [-0.55, -0.15, 0.36],a: [-0.42, -0.05, 0.90],L: 0.94, hueShift: 0.12 },
    { c: [0.58, -0.12, 0.34], a: [0.44, -0.04, 0.90], L: 0.92, hueShift: -0.20 },
    { c: [-0.12, -0.58, 0.42],a: [-0.08, -0.25, 0.96],L: 0.86, hueShift: 0.0 },
    { c: [0.18, 0.22, -0.22], a: [0.12, 0.25, 0.96],  L: 0.82, hueShift: 0.30 },
  ];

  const wilt = { c: [0.76, -0.76, 0.05], a: [0.35, -0.78, 0.52], L: 0.72, hueShift: 0.0 };

  const buds = [
    { c: [-0.32, 1.22, -0.15], a: [-0.22, 0.92, 0.32], L: 0.62 },
    { c: [0.38, 1.18, -0.18],  a: [0.25, 0.90, 0.35],  L: 0.65 },
    { c: [-0.88, 0.05, -0.12], a: [-0.78, 0.22, 0.58], L: 0.58 },
    { c: [0.88, -0.22, -0.10], a: [0.76, -0.15, 0.63], L: 0.56 },
  ];

  // Tallos convergentes desde la base inferior
  for (const f of [...bouquetFlowers, wilt, ...buds]) {
    const ax = normalize3(f.a);
    const back = [
      f.c[0] - ax[0] * 0.55,
      f.c[1] - ax[1] * 0.55,
      f.c[2] - ax[2] * 0.55,
    ];
    addStem(back, root, 0.02, 20, 0.06);
    addStem(f.c, back, 0.015, 12, 0.03);
  }

  // Corona de hojas envolventes en el ramo
  const leaves = [
    { o: [-0.15, -0.75, -0.15], d: [-0.68, 0.45, 0.45], len: 1.05, w: 0.30, wilt: 0.2 },
    { o: [0.15, -0.75, -0.15],  d: [0.68, 0.45, 0.45],  len: 1.05, w: 0.30, wilt: 0.2 },
    { o: [-0.25, -1.05, -0.10], d: [-0.75, 0.15, 0.50], len: 1.12, w: 0.32, wilt: 0.3 },
    { o: [0.25, -1.05, -0.10],  d: [0.75, 0.15, 0.50],  len: 1.12, w: 0.32, wilt: 0.3 },
    { o: [-0.10, -1.25, -0.05], d: [-0.45, -0.15, 0.65],len: 0.98, w: 0.28, wilt: 0.35 },
    { o: [0.12, -1.25, -0.05],  d: [0.48, -0.15, 0.65], len: 0.98, w: 0.28, wilt: 0.35 },
    { o: [0.0, -0.45, -0.28],   d: [0.05, 0.85, 0.35],  len: 0.95, w: 0.26, wilt: 0.15 },
    { o: [-0.35, -0.55, -0.22], d: [-0.45, 0.72, 0.42], len: 0.92, w: 0.26, wilt: 0.2 },
  ];

  for (const lf of leaves) {
    addLeaf(lf.o, lf.d, lf.len, lf.w, lf.wilt);
  }

  // Capullos y flores
  for (const b of buds) {
    addBud(b.c, b.a, b.L);
  }

  addLily(wilt.c, wilt.a, wilt.L, { wilt: true, hueShift: wilt.hueShift });

  for (const f of bouquetFlowers) {
    addLily(f.c, f.a, f.L, { wilt: false, hueShift: f.hueShift });
  }

  // Hebras finas del fondo
  const bins = new Map();
  const bh = 0.035;
  surfSamples.forEach((p, idx) => {
    const key = Math.floor(p[1] / bh);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(idx);
  });

  let made = 0;
  let guard = 0;
  const maxLines = 3600;

  while (made < maxLines && guard++ < 140000) {
    const a = surfSamples[Math.floor(rand() * surfSamples.length)];
    const rowKey = Math.floor(a[1] / bh) + Math.floor((rand() - 0.5) * 4);
    const row = bins.get(rowKey);
    if (!row || row.length === 0) continue;

    const b = surfSamples[row[Math.floor(rand() * row.length)]];
    const dx = Math.abs(a[0] - b[0]);
    const dy = Math.abs(a[1] - b[1]);
    if (dx < 0.28 || dx > 1.45 || dy > 0.15) continue;

    const zSpan = Math.min(a[2], b[2]) - (0.18 + rand() * 0.45);
    const col = [0.92, 0.72, 0.88, 0.075];
    pushLine([a[0], a[1], zSpan], [b[0], b[1], zSpan], col);
    made++;
  }
}

buildScene();

// --- Shaders WebGL ---
const vsBaseSrc = `
  attribute vec3 aPos;
  attribute vec4 aColor;
  uniform mat4 uMVP;
  varying vec4 vColor;
  void main() {
    gl_Position = uMVP * vec4(aPos, 1.0);
    vColor = aColor;
  }
`;

const fsBaseSrc = `
  precision mediump float;
  varying vec4 vColor;
  void main() {
    gl_FragColor = vColor;
  }
`;

const vsPointSrc = `
  attribute vec3 aPos;
  attribute vec4 aColor;
  attribute float aSize;
  uniform mat4 uMVP;
  varying vec4 vColor;
  void main() {
    gl_Position = uMVP * vec4(aPos, 1.0);
    gl_PointSize = aSize * (2.2 / max(0.4, gl_Position.w));
    vColor = aColor;
  }
`;

const fsPointSrc = `
  precision mediump float;
  varying vec4 vColor;
  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(c, c);
    if (r2 > 1.0) discard;
    float soft = smoothstep(1.0, 0.2, r2);
    gl_FragColor = vec4(vColor.rgb, vColor.a * soft);
  }
`;

function createProgram(vsSource, fsSource) {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vs, vsSource);
  gl.compileShader(vs);

  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fs, fsSource);
  gl.compileShader(fs);

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  return prog;
}

const baseProg = createProgram(vsBaseSrc, fsBaseSrc);
const pointProg = createProgram(vsPointSrc, fsPointSrc);

function createBuffer(data) {
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  return buf;
}

const meshPosBuf = createBuffer(meshPositions);
const meshColBuf = createBuffer(meshColors);
const ptPosBuf = createBuffer(pointPositions);
const ptColBuf = createBuffer(pointColors);
const ptSizeBuf = createBuffer(pointSizes);
const lnPosBuf = createBuffer(linePositions);
const lnColBuf = createBuffer(lineColors);

function perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  return [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ];
}

function multiplyMat4(a, b) {
  const out = new Array(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function translateMat4(m, x, y, z) {
  return multiplyMat4(m, [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1,
  ]);
}

function rotateYMat4(m, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return multiplyMat4(m, [
    c, 0, -s, 0,
    0, 1, 0, 0,
    s, 0, c, 0,
    0, 0, 0, 1,
  ]);
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);
}
window.addEventListener("resize", resize);
resize();

gl.enable(gl.BLEND);
gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
gl.enable(gl.DEPTH_TEST);

let rotY = 0;
let dragX = 0;
let isDragging = false;
let lastX = 0;

canvas.addEventListener("mousedown", (e) => {
  isDragging = true;
  lastX = e.clientX;
});
window.addEventListener("mouseup", () => (isDragging = false));
window.addEventListener("mousemove", (e) => {
  if (!isDragging) return;
  dragX += (e.clientX - lastX) * 0.008;
  lastX = e.clientX;
});

function render() {
  rotY += 0.0032;
  gl.clearColor(0.03, 0.02, 0.05, 1.0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  const aspect = canvas.width / Math.max(1, canvas.height);
  const proj = perspective((48 * Math.PI) / 180, aspect, 0.1, 50.0);
  let model = [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
  model = translateMat4(model, 0, 0.08, -3.85);
  model = rotateYMat4(model, rotY + dragX);
  const mvp = multiplyMat4(proj, model);

  gl.depthMask(true);
  gl.useProgram(baseProg);
  gl.uniformMatrix4fv(gl.getUniformLocation(baseProg, "uMVP"), false, new Float32Array(mvp));

  const mPosLoc = gl.getAttribLocation(baseProg, "aPos");
  gl.bindBuffer(gl.ARRAY_BUFFER, meshPosBuf);
  gl.enableVertexAttribArray(mPosLoc);
  gl.vertexAttribPointer(mPosLoc, 3, gl.FLOAT, false, 0, 0);

  const mColLoc = gl.getAttribLocation(baseProg, "aColor");
  gl.bindBuffer(gl.ARRAY_BUFFER, meshColBuf);
  gl.enableVertexAttribArray(mColLoc);
  gl.vertexAttribPointer(mColLoc, 4, gl.FLOAT, false, 0, 0);

  gl.drawArrays(gl.TRIANGLES, 0, meshPositions.length / 3);

  gl.depthMask(false);
  gl.bindBuffer(gl.ARRAY_BUFFER, lnPosBuf);
  gl.vertexAttribPointer(mPosLoc, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, lnColBuf);
  gl.vertexAttribPointer(mColLoc, 4, gl.FLOAT, false, 0, 0);

  gl.drawArrays(gl.LINES, 0, linePositions.length / 3);

  gl.useProgram(pointProg);
  gl.uniformMatrix4fv(gl.getUniformLocation(pointProg, "uMVP"), false, new Float32Array(mvp));

  const pPosLoc = gl.getAttribLocation(pointProg, "aPos");
  gl.bindBuffer(gl.ARRAY_BUFFER, ptPosBuf);
  gl.enableVertexAttribArray(pPosLoc);
  gl.vertexAttribPointer(pPosLoc, 3, gl.FLOAT, false, 0, 0);

  const pColLoc = gl.getAttribLocation(pointProg, "aColor");
  gl.bindBuffer(gl.ARRAY_BUFFER, ptColBuf);
  gl.enableVertexAttribArray(pColLoc);
  gl.vertexAttribPointer(pColLoc, 4, gl.FLOAT, false, 0, 0);

  const pSizeLoc = gl.getAttribLocation(pointProg, "aSize");
  gl.bindBuffer(gl.ARRAY_BUFFER, ptSizeBuf);
  gl.enableVertexAttribArray(pSizeLoc);
  gl.vertexAttribPointer(pSizeLoc, 1, gl.FLOAT, false, 0, 0);

  gl.drawArrays(gl.POINTS, 0, pointPositions.length / 3);

  requestAnimationFrame(render);
}

render();