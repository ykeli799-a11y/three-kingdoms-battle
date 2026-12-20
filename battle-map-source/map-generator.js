const MAP_W = 800;
const MAP_H = 900;
const GRID_COLS = 100;
const GRID_ROWS = 115;
const STORAGE_KEY = "dw_origins_tactical_campaign_v1";

const ARCHETYPES = {
  north_south: { label: "南北夾擊", blueY: [0.10, 0.24], redY: [0.76, 0.90] },
  east_west: { label: "東西對峙", blueX: [0.12, 0.28], redX: [0.72, 0.88] },
  central_basin: { label: "中央盆地", hubCenter: true },
  multi_gorge: { label: "多路峽谷", lanes: 3 },
  s_ridge: { label: "S形天險", winding: true }
};

const BASE_NAMES = [
  "虎牢關", "汜水營", "洛陽北寨", "函谷隘口", "常山堡", "真定渡", "官渡糧倉", "白馬津",
  "烏巢屯", "赤壁水寨", "濡須口", "合肥新城", "荊州南壘", "宛城哨站", "斜谷棧道", "劍閣關"
];

const DEFAULT_STAGES = [
  { id: "stage_1", tag: "第1關", name: "虎牢關前哨戰", archetype: "north_south", seed: 10421, moraleBonus: 0 },
  { id: "stage_2", tag: "第2關", name: "常山山地會戰", archetype: "s_ridge", seed: 20893, moraleBonus: 4 },
  { id: "stage_3", tag: "第3關", name: "官渡糧道爭奪", archetype: "central_basin", seed: 31577, moraleBonus: 6 },
  { id: "stage_4", tag: "第4關", name: "赤壁水陸連營", archetype: "multi_gorge", seed: 42919, moraleBonus: 8 },
  { id: "custom_1", tag: "自訂", name: "自訂山谷奇襲戰", archetype: "east_west", seed: 55109, moraleBonus: 0, custom: true }
];

function createRng(seed) {
  let a = (Number(seed) || 1337) >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, seed, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return val / norm;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function buildOrganicPolyline(a, b, rng, radiusA, radiusB, deadEnd = false) {
  // 以多層低頻彎曲建立山谷路線，避免五段折線造成的圓管感。
  const pts = [];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const segs = deadEnd ? 9 : Math.max(12, Math.min(20, Math.round(len / 48)));
  const phaseA = rng() * Math.PI * 2;
  const phaseB = rng() * Math.PI * 2;
  const phaseC = rng() * Math.PI * 2;
  const amplitude = Math.min(92, Math.max(22, len * 0.17));
  const rough = Array.from({ length: segs + 1 }, () => (rng() - 0.5) * amplitude * 0.42);

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const envelope = Math.sin(Math.PI * t);
    const wave = Math.sin(t * Math.PI * 2.1 + phaseA) * 0.48 +
      Math.sin(t * Math.PI * 4.3 + phaseB) * 0.24 +
      Math.sin(t * Math.PI * 6.7 + phaseC) * 0.12;
    const x = a.x + dx * t + nx * (wave * amplitude + rough[i]) * envelope;
    const y = a.y + dy * t + ny * (wave * amplitude + rough[i]) * envelope;
    const taper = radiusA + (radiusB - radiusA) * t;
    const bank = 0.86 + Math.sin(t * Math.PI * 3 + phaseB) * 0.12 + rng() * 0.16;
    pts.push({ x, y, r: Math.max(5, taper * bank) });
  }
  return pts;
}

function generateBattlefield(stageCfg) {
  const rng = createRng(stageCfg.seed);
  const arch = ARCHETYPES[stageCfg.archetype] || ARCHETYPES.north_south;
  const baseCount = 9 + Math.floor(rng() * 5);

  const bases = [];
  const usedNames = new Set();
  const pickName = () => {
    for (let k = 0; k < 30; k++) {
      const candidate = BASE_NAMES[Math.floor(rng() * BASE_NAMES.length)];
      if (!usedNames.has(candidate)) {
        usedNames.add(candidate);
        return candidate;
      }
    }
    return "山寨" + (bases.length + 1);
  };

  // 每個 Seed 決定不同主軸與據點分布，讓重生改變整體布局。
  const layoutMode = Math.floor(rng() * 6);
  const axisMode = Math.floor(rng() * 4);
  let blueMain, redMain;
  if (axisMode === 0) {
    blueMain = { x: 150 + rng() * 500, y: 95 + rng() * 105 };
    redMain = { x: 150 + rng() * 500, y: 700 + rng() * 105 };
  } else if (axisMode === 1) {
    blueMain = { x: 105 + rng() * 105, y: 180 + rng() * 540 };
    redMain = { x: 590 + rng() * 105, y: 180 + rng() * 540 };
  } else if (axisMode === 2) {
    blueMain = { x: 105 + rng() * 125, y: 105 + rng() * 125 };
    redMain = { x: 570 + rng() * 125, y: 670 + rng() * 125 };
  } else {
    blueMain = { x: 570 + rng() * 125, y: 105 + rng() * 125 };
    redMain = { x: 105 + rng() * 125, y: 670 + rng() * 125 };
  }

  bases.push({
    id: "b0", name: "我方本陣", x: blueMain.x, y: blueMain.y, radius: 34,
    faction: "blue", isHQ: true, hp: 100, maxHp: 100, captureProgress: 0
  });
  bases.push({
    id: "b1", name: "敵方大本營", x: redMain.x, y: redMain.y, radius: 38,
    faction: "red", isHQ: true, hp: 100, maxHp: 100, captureProgress: 0
  });

  const layoutCenter = { x: MAP_W * (0.30 + rng() * 0.40), y: MAP_H * (0.30 + rng() * 0.40) };
  const layoutAngle = rng() * Math.PI * 2;
  const spreadX = 150 + rng() * 150;
  const spreadY = 170 + rng() * 190;

  for (let i = 2; i < baseCount; i++) {
    let bx = MAP_W * 0.5, by = MAP_H * 0.5, ok = false;
    for (let attempt = 0; attempt < 180; attempt++) {
      const u = rng(), v = rng();
      if (layoutMode === 0) {
        bx = 65 + u * (MAP_W - 130); by = 150 + v * (MAP_H - 300);
      } else if (layoutMode === 1) {
        const a = rng() * Math.PI * 2, r = 65 + Math.sqrt(u) * 290;
        bx = layoutCenter.x + Math.cos(a) * r; by = layoutCenter.y + Math.sin(a) * r * 1.12;
      } else if (layoutMode === 2) {
        const side = rng() < 0.5 ? -1 : 1;
        bx = layoutCenter.x + side * (45 + u * spreadX) + (v - 0.5) * 100;
        by = 125 + v * (MAP_H - 250);
      } else if (layoutMode === 3) {
        const bend = Math.sin(u * Math.PI * 2 + layoutAngle) * 180;
        bx = MAP_W * (0.12 + u * 0.76) + bend * Math.cos(layoutAngle);
        by = MAP_H * (0.12 + v * 0.76) + bend * Math.sin(layoutAngle);
      } else if (layoutMode === 4) {
        const side = rng() < 0.52 ? -1 : 1;
        bx = layoutCenter.x + side * (90 + rng() * spreadX) + (u - 0.5) * 125;
        by = layoutCenter.y + (v - 0.5) * spreadY * 1.7;
      } else {
        const a = layoutAngle + (u - 0.5) * Math.PI * 1.65, r = 100 + v * 290;
        bx = layoutCenter.x + Math.cos(a) * r; by = layoutCenter.y + Math.sin(a) * r * 1.25;
      }
      bx = Math.max(75, Math.min(MAP_W - 75, bx));
      by = Math.max(90, Math.min(MAP_H - 90, by));
      ok = bases.every(other => Math.hypot(other.x - bx, other.y - by) > 92);
      if (ok) break;
    }
    const dBlue = Math.hypot(bx - blueMain.x, by - blueMain.y);
    const dRed = Math.hypot(bx - redMain.x, by - redMain.y);
    let faction = "neutral";
    if (dBlue < dRed * 0.78 && rng() < 0.72) faction = "blue";
    else if (dRed < dBlue * 0.82 && rng() < 0.76) faction = "red";
    else if (rng() < 0.22) faction = rng() < 0.5 ? "blue" : "red";
    bases.push({
      id: "b" + i, name: pickName(), x: bx, y: by, radius: 21 + rng() * 15,
      faction, isHQ: false, hp: 100, maxHp: 100, captureProgress: 0
    });
  }

  // 獨立於道路網的連續山脈骨架，每次重生依 seed 改變。
  const terrainRidges = [];
  const ridgeCount = 5 + Math.floor(rng() * 3);
  for (let ri = 0; ri < ridgeCount; ri++) {
    const vertical = rng() < 0.5;
    const points = [];
    const phase = rng() * Math.PI * 2;
    const span = vertical ? MAP_H : MAP_W;
    const center = (vertical ? MAP_W : MAP_H) * (0.12 + rng() * 0.76);
    const amplitude = 42 + rng() * 76;
    const frequency = 0.7 + rng() * 1.2;
    const width = 34 + rng() * 48;
    for (let si = 0; si <= 18; si++) {
      const t = si / 18;
      const envelope = 0.58 + Math.sin(Math.PI * t) * 0.42;
      const bend = Math.sin(t * Math.PI * 2 * frequency + phase) * amplitude +
        Math.sin(t * Math.PI * 5.1 + phase * 1.7) * amplitude * 0.24;
      const cross = center + bend * envelope + (rng() - 0.5) * 13;
      points.push(vertical ? { x: cross, y: t * span } : { x: t * span, y: cross });
    }
    terrainRidges.push({ id: "ridge_" + ri, points, width, strength: 0.30 + rng() * 0.18 });
  }

  const edges = [];
  const pairWeights = new Map();
  const connected = new Set([0]);
  while (connected.size < bases.length) {
    let bestDist = Infinity;
    let bestU = 0, bestV = 1;
    for (const u of connected) {
      for (let v = 0; v < bases.length; v++) {
        if (connected.has(v)) continue;
        const pairKey = u < v ? u + ":" + v : v + ":" + u;
        if (!pairWeights.has(pairKey)) pairWeights.set(pairKey, 0.52 + rng() * 1.18);
        const d = Math.hypot(bases[u].x - bases[v].x, bases[u].y - bases[v].y) * pairWeights.get(pairKey);
        if (d < bestDist) {
          bestDist = d;
          bestU = u;
          bestV = v;
        }
      }
    }
    connected.add(bestV);
    const rA = 8 + rng() * 11;
    const rB = 8 + rng() * 11;
    edges.push({
      from: bases[bestU].id,
      to: bases[bestV].id,
      pts: buildOrganicPolyline(bases[bestU], bases[bestV], rng, rA, rB, false)
    });
  }

  const extraLoops = 4 + Math.floor(rng() * 5);
  for (let l = 0; l < extraLoops; l++) {
    const u = Math.floor(rng() * bases.length);
    const v = Math.floor(rng() * bases.length);
    if (u === v) continue;
    const exists = edges.some(e => (e.from === bases[u].id && e.to === bases[v].id) || (e.from === bases[v].id && e.to === bases[u].id));
    if (!exists) {
      edges.push({
        from: bases[u].id,
        to: bases[v].id,
        pts: buildOrganicPolyline(bases[u], bases[v], rng, 7 + rng() * 9, 7 + rng() * 9, false)
      });
    }
  }

  const spurs = [];
  const spurCount = 7 + Math.floor(rng() * 5);
  for (let s = 0; s < spurCount; s++) {
    const srcBase = bases[Math.floor(rng() * bases.length)];
    const angle = rng() * Math.PI * 2;
    const dist = 75 + rng() * 110;
    const endPt = {
      x: Math.max(60, Math.min(MAP_W - 60, srcBase.x + Math.cos(angle) * dist)),
      y: Math.max(70, Math.min(MAP_H - 70, srcBase.y + Math.sin(angle) * dist))
    };
    spurs.push({
      pts: buildOrganicPolyline(srcBase, endPt, rng, 10 + rng() * 8, 4 + rng() * 4, true)
    });
  }

  const cellW = MAP_W / GRID_COLS;
  const cellH = MAP_H / GRID_ROWS;
  const walkableGrid = Array.from({ length: GRID_ROWS }, () => new Uint8Array(GRID_COLS));
  const allPolylines = [...edges.map(e => e.pts), ...spurs.map(sp => sp.pts)];

  for (let gy = 0; gy < GRID_ROWS; gy++) {
    const wy = (gy + 0.5) * cellH;
    for (let gx = 0; gx < GRID_COLS; gx++) {
      const wx = (gx + 0.5) * cellW;
      let minSigned = Infinity;

      for (const b of bases) {
        const d = Math.hypot(wx - b.x, wy - b.y) - (b.radius * 0.86);
        if (d < minSigned) minSigned = d;
      }

      for (const poly of allPolylines) {
        for (let i = 0; i < poly.length - 1; i++) {
          const p1 = poly[i];
          const p2 = poly[i + 1];
          const segDist = distToSegment(wx, wy, p1.x, p1.y, p2.x, p2.y);
          const avgR = ((p1.r + p2.r) * 0.5) * 0.82;
          const d = segDist - avgR;
          if (d < minSigned) minSigned = d;
        }
      }

      const n = fbm(gx * 0.11, gy * 0.11, stageCfg.seed, 3);
      const erosion = (n - 0.5) * 26;
      walkableGrid[gy][gx] = (minSigned + erosion) <= 0 ? 1 : 0;
    }
  }

  for (const b of bases) {
    const cgx = Math.max(1, Math.min(GRID_COLS - 2, Math.floor(b.x / cellW)));
    const cgy = Math.max(1, Math.min(GRID_ROWS - 2, Math.floor(b.y / cellH)));
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        walkableGrid[cgy + dy][cgx + dx] = 1;
      }
    }
  }

  const navNodes = [];
  const baseNodeIndex = {};
  bases.forEach((b, idx) => {
    baseNodeIndex[b.id] = navNodes.length;
    navNodes.push({ id: "n_b_" + idx, x: b.x, y: b.y, baseId: b.id, adj: [] });
  });

  edges.forEach((e, eIdx) => {
    let prevIdx = baseNodeIndex[e.from];
    for (let p = 1; p < e.pts.length - 1; p++) {
      const pt = e.pts[p];
      const nIdx = navNodes.length;
      navNodes.push({ id: `n_e_${eIdx}_${p}`, x: pt.x, y: pt.y, adj: [] });
      const cost = Math.hypot(navNodes[prevIdx].x - pt.x, navNodes[prevIdx].y - pt.y);
      navNodes[prevIdx].adj.push({ to: nIdx, cost });
      navNodes[nIdx].adj.push({ to: prevIdx, cost });
      prevIdx = nIdx;
    }
    const endIdx = baseNodeIndex[e.to];
    const cost = Math.hypot(navNodes[prevIdx].x - navNodes[endIdx].x, navNodes[prevIdx].y - navNodes[endIdx].y);
    navNodes[prevIdx].adj.push({ to: endIdx, cost });
    navNodes[endIdx].adj.push({ to: prevIdx, cost });
  });

  const units = [
    { id: "u_player", name: "玩家主將", faction: "blue", isPlayer: true, x: bases[0].x, y: bases[0].y + 12, hp: 150, maxHp: 150, atk: 26, speed: 78, path: [], targetBaseId: null, clashTimer: 0 },
    { id: "u_ally_1", name: "關平", faction: "blue", isPlayer: false, x: bases[0].x - 20, y: bases[0].y + 6, hp: 110, maxHp: 110, atk: 17, speed: 58, path: [], targetBaseId: null, clashTimer: 0 },
    { id: "u_ally_2", name: "張苞", faction: "blue", isPlayer: false, x: bases[0].x + 20, y: bases[0].y + 6, hp: 110, maxHp: 110, atk: 17, speed: 58, path: [], targetBaseId: null, clashTimer: 0 },
    { id: "u_enemy_boss", name: "呂布", faction: "red", isBoss: true, x: bases[1].x, y: bases[1].y - 10, hp: 180, maxHp: 180, atk: 24, speed: 54, path: [], targetBaseId: null, clashTimer: 0 },
    { id: "u_enemy_1", name: "高順", faction: "red", isBoss: false, x: bases[1].x - 24, y: bases[1].y - 18, hp: 105, maxHp: 105, atk: 15, speed: 52, path: [], targetBaseId: null, clashTimer: 0 },
    { id: "u_enemy_2", name: "張遼", faction: "red", isBoss: false, x: bases[1].x + 24, y: bases[1].y - 18, hp: 115, maxHp: 115, atk: 17, speed: 56, path: [], targetBaseId: null, clashTimer: 0 }
  ];

  return {
    seed: stageCfg.seed,
    archetype: stageCfg.archetype,
    archetypeLabel: arch.label,
    layoutMode,
    axisMode,
    terrainConfig: {
      generator: "mulberry32-value-noise-fbm-sdf",
      seed: stageCfg.seed,
      width: MAP_W,
      height: MAP_H,
      gridCols: GRID_COLS,
      gridRows: GRID_ROWS,
      erosionStrength: 26
    },
    moraleBonus: stageCfg.moraleBonus || 0,
    bases,
    terrainRidges,
    edges,
    spurs,
    walkableGrid,
    navNodes,
    units,
    objectiveBaseId: bases[1].id,
    battleTime: 0,
    status: "playing"
  };
}