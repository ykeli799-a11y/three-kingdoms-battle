let saveData = {
  cleared: {},
  stages: JSON.parse(JSON.stringify(DEFAULT_STAGES))
};

try {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    const parsed = JSON.parse(raw);
    if (parsed.cleared) saveData.cleared = parsed.cleared;
    if (Array.isArray(parsed.stages) && parsed.stages.length > 0) saveData.stages = parsed.stages;
  }
} catch (e) {}

function persistSave() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saveData));
  } catch (e) {}
}

let currentStageIdx = 0;
let world = generateBattlefield(saveData.stages[0]);
let paused = false;
let simSpeed = 1;
let selectedBaseId = null;
let selectedUnitId = null;
let logs = [];
let invalidClickMarker = null;
let clashEffects = [];

const cam = { x: 0, y: 0, scale: 1 };

const canvas = document.getElementById("map-canvas");
const ctx = canvas.getContext("2d");
const viewport = document.getElementById("viewport");

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { el.style.display = "none"; }, 1800);
}

function updateCommandHint(message = null) {
  const el = document.getElementById("command-hint");
  if (!el) return;
  const unit = selectedUnitId ? world.units.find(u => u.id === selectedUnitId && u.hp > 0) : null;
  el.textContent = message || (unit ? `已選：${unit.name}｜點地圖或據點下令` : "指揮：先點選藍軍部隊，再點目的地");
}

function addLog(text, focusX = null, focusY = null) {
  const timeStr = `${Math.floor(world.battleTime / 60)}:${String(Math.floor(world.battleTime % 60)).padStart(2, "0")}`;
  logs.unshift({ timeStr, text, x: focusX, y: focusY });
  if (logs.length > 35) logs.pop();
  document.getElementById("log-latest").textContent = `${timeStr} ${text}`;
  renderLogHistory();
}

function renderLogHistory() {
  const box = document.getElementById("log-history");
  box.innerHTML = "";
  logs.forEach(item => {
    const div = document.createElement("div");
    div.className = "log-entry";
    div.textContent = `[${item.timeStr}] ${item.text}`;
    div.onclick = () => {
      if (item.x !== null && item.y !== null) focusCameraOn(item.x, item.y);
    };
    box.appendChild(div);
  });
}

function resizeCanvas() {
  const rect = viewport.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function resetCamera() {
  const rect = viewport.getBoundingClientRect();
  const fitScale = Math.min(rect.width / MAP_W, rect.height / MAP_H) * 0.96;
  cam.scale = Math.max(0.35, Math.min(2.5, fitScale));
  cam.x = (rect.width - MAP_W * cam.scale) * 0.5;
  cam.y = (rect.height - MAP_H * cam.scale) * 0.5;
}

function focusCameraOn(wx, wy) {
  const rect = viewport.getBoundingClientRect();
  cam.x = rect.width * 0.5 - wx * cam.scale;
  cam.y = rect.height * 0.5 - wy * cam.scale;
}

function screenToWorld(sx, sy) {
  return {
    x: (sx - cam.x) / cam.scale,
    y: (sy - cam.y) / cam.scale
  };
}

function isWalkable(wx, wy) {
  if (wx < 0 || wy < 0 || wx >= MAP_W || wy >= MAP_H) return false;
  const gx = Math.min(GRID_COLS - 1, Math.max(0, Math.floor((wx / MAP_W) * GRID_COLS)));
  const gy = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor((wy / MAP_H) * GRID_ROWS)));
  return world.walkableGrid[gy][gx] === 1;
}

function findNearestWalkablePoint(wx, wy, maxRadius = 70) {
  if (isWalkable(wx, wy)) return { x: wx, y: wy, found: true };
  for (let r = 8; r <= maxRadius; r += 6) {
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      const nx = wx + Math.cos(ang) * r;
      const ny = wy + Math.sin(ang) * r;
      if (isWalkable(nx, ny)) return { x: nx, y: ny, found: true };
    }
  }
  return { x: wx, y: wy, found: false };
}

function findNearestNavNode(wx, wy) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < world.navNodes.length; i++) {
    const d = Math.hypot(world.navNodes[i].x - wx, world.navNodes[i].y - wy);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function computeRoadPath(fromX, fromY, toX, toY) {
  const startSnap = findNearestWalkablePoint(fromX, fromY, 60);
  const goalSnap = findNearestWalkablePoint(toX, toY, 60);

  const dist = Math.hypot(goalSnap.x - startSnap.x, goalSnap.y - startSnap.y);
  const samples = Math.max(2, Math.ceil(dist / 10));
  let clearDirect = true;
  for (let s = 1; s < samples; s++) {
    const t = s / samples;
    const sx = startSnap.x + (goalSnap.x - startSnap.x) * t;
    const sy = startSnap.y + (goalSnap.y - startSnap.y) * t;
    if (!isWalkable(sx, sy)) {
      clearDirect = false;
      break;
    }
  }
  if (clearDirect) return [{ x: goalSnap.x, y: goalSnap.y }];

  const nCount = world.navNodes.length;
  const distArr = new Array(nCount).fill(Infinity);
  const prevArr = new Array(nCount).fill(-1);
  const visited = new Uint8Array(nCount);

  const sNode = findNearestNavNode(startSnap.x, startSnap.y);
  const gNode = findNearestNavNode(goalSnap.x, goalSnap.y);
  distArr[sNode] = 0;

  for (let iter = 0; iter < nCount; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < nCount; i++) {
      if (!visited[i] && distArr[i] < best) {
        best = distArr[i];
        u = i;
      }
    }
    if (u === -1 || u === gNode) break;
    visited[u] = 1;

    for (const edge of world.navNodes[u].adj) {
      if (!visited[edge.to]) {
        const nd = distArr[u] + edge.cost;
        if (nd < distArr[edge.to]) {
          distArr[edge.to] = nd;
          prevArr[edge.to] = u;
        }
      }
    }
  }

  const nodePath = [];
  let cur = gNode;
  while (cur !== -1) {
    nodePath.push({ x: world.navNodes[cur].x, y: world.navNodes[cur].y });
    cur = prevArr[cur];
  }
  nodePath.reverse();
  nodePath.push({ x: goalSnap.x, y: goalSnap.y });
  return nodePath;
}

function moveUnitWithCollision(unit, dx, dy) {
  const nx = unit.x + dx;
  const ny = unit.y + dy;
  if (isWalkable(nx, ny)) {
    unit.x = nx;
    unit.y = ny;
    return true;
  }
  if (isWalkable(nx, unit.y)) {
    unit.x = nx;
    return true;
  }
  if (isWalkable(unit.x, ny)) {
    unit.y = ny;
    return true;
  }
  return false;
}

function commandUnitToBase(unit, base) {
  if (unit.hp <= 0) return;
  unit.targetBaseId = base.id;
  unit.path = computeRoadPath(unit.x, unit.y, base.x, base.y);
  if (unit.faction === "blue") {
    selectedUnitId = unit.id;
    updateCommandHint(`命令：${unit.name} 前往「${base.name}」`);
  }
}

function commandUnitToPoint(unit, wx, wy) {
  if (unit.hp <= 0) return;
  const snap = findNearestWalkablePoint(wx, wy, 65);
  if (!snap.found) {
    invalidClickMarker = { x: wx, y: wy, ttl: 1.0 };
    showToast("該處為陡峭山崖，無法通行");
    return;
  }
  if (!isWalkable(wx, wy)) {
    invalidClickMarker = { x: wx, y: wy, ttl: 1.0 };
    showToast("目標位於山崖，改道至最近山徑");
  }
  unit.targetBaseId = null;
  unit.path = computeRoadPath(unit.x, unit.y, snap.x, snap.y);
  selectedUnitId = unit.id;
  updateCommandHint(`命令：${unit.name} 前往指定位置`);
}

function assignInitialOrders() {
  const blueBases = world.bases.filter(b => b.faction === "blue" || b.faction === "neutral");
  world.units.forEach((u, idx) => {
    if (u.isGarrison || u.isGatekeeper || u.faction !== "red") return;
    const target = blueBases[idx % Math.max(1, blueBases.length)] || world.bases[0];
    if (target) commandUnitToBase(u, target);
  });
  selectedUnitId = null;
  updateCommandHint("指揮：先點選藍軍部隊，再點目的地");
}

function updateTopBattlePower() {
  const alive = world.units.filter(u => u.hp > 0);
  const power = alive.reduce((sum, u) => sum + Math.round((u.atk || 0) * (u.hp / Math.max(1, u.maxHp))), 0);
  const el = document.getElementById("battle-power");
  if (el) el.textContent = `戰力 ${power}`;
  const seed = document.getElementById("top-seed");
  if (seed && document.activeElement !== seed) seed.value = String(world.seed);
  const archetype = document.getElementById("top-archetype");
  if (archetype && document.activeElement !== archetype) archetype.value = world.archetype;
}

function updateMoraleAndVictory() {
  let blueBases = 0, redBases = 0;
  for (const b of world.bases) {
    if (b.faction === "blue") blueBases++;
    else if (b.faction === "red") redBases++;
  }
  const total = Math.max(1, blueBases + redBases);
  const baseRatio = (blueBases / total) * 100;
  const enemyAlive = world.units.filter(u => u.faction === "red" && u.hp > 0).length;
  const allyAlive = world.units.filter(u => u.faction === "blue" && u.hp > 0).length;

  let blueMorale = Math.round(baseRatio * 0.65 + (enemyAlive <= 1 ? 15 : 0) + (allyAlive === 0 ? -15 : 0) + world.moraleBonus);
  blueMorale = Math.max(10, Math.min(90, blueMorale));
  const redMorale = 100 - blueMorale;

  updateTopBattlePower();
  document.getElementById("morale-blue-text").textContent = `我方士氣 ${blueMorale}%`;
  document.getElementById("morale-red-text").textContent = `敵方 ${redMorale}%`;
  document.getElementById("morale-blue-bar").style.width = `${blueMorale}%`;
  document.getElementById("morale-red-bar").style.width = `${redMorale}%`;

  const redHQ = world.bases.find(b => b.id === "b1");
  const blueHQ = world.bases.find(b => b.id === "b0");
  const boss = world.units.find(u => u.isBoss);
  const player = world.units.find(u => u.isPlayer);

  if (world.status === "playing") {
    if ((redHQ && redHQ.faction === "blue") || (boss && boss.hp <= 0)) {
      world.status = "victory";
      const st = saveData.stages[currentStageIdx];
      if (st) {
        saveData.cleared[st.id] = true;
        persistSave();
      }
      addLog("捷報！成功攻破敵軍大本營或擊退敵軍大將，戰役勝利！", redHQ?.x, redHQ?.y);
      showToast("戰役勝利！進度已儲存");
    } else if ((blueHQ && blueHQ.faction === "red") || (player && player.hp <= 0)) {
      world.status = "defeat";
      addLog("我方本陣失守或主將敗退，戰局陷入苦戰！", blueHQ?.x, blueHQ?.y);
      showToast("本陣告急，可按「↻ 重生」重新挑戰");
    }
  }
}


function setupBattleDefenses() {
  world.gates = [];
  // 敵方與中立據點配置守將；主將未敗，據點不能開始易手。
  for (const base of world.bases) {
    if (base.isHQ || base.faction === "blue") continue;
    const id = "u_guard_" + base.id;
    base.commanderUnitId = id;
    base.captureProgress = 0;
    base.captureRequired = 10 + Math.floor(hash2D(base.x, base.y, world.seed + 812) * 5);
    world.units.push({
      id, name: "守將·" + base.name, faction: "red", isBoss: true,
      isGarrison: true, guardBaseId: base.id,
      x: base.x, y: base.y, hp: 110, maxHp: 110,
      atk: 17, speed: 0, path: [], targetBaseId: null, clashTimer: 0
    });
  }

  // 從通往敵方區域的路線挑選兩處狹口，配置關將。
  const candidates = world.edges.filter(edge => {
    const a = world.bases.find(b => b.id === edge.from);
    const b = world.bases.find(b => b.id === edge.to);
    return a && b && (a.faction !== "blue" || b.faction !== "blue");
  });
  const pool = candidates.slice();
  for (let i = 0; i < Math.min(2, pool.length); i++) {
    const pick = Math.floor(hash2D(i, world.seed, world.seed + 991) * pool.length);
    const edge = pool.splice(pick, 1)[0];
    const p = edge.pts[Math.floor(edge.pts.length * 0.5)];
    const gate = {
      id: "gate_" + i, name: i === 0 ? "峽谷關卡" : "山道隘口",
      x: p.x, y: p.y, radius: 25, faction: "red",
      guardUnitId: "u_gate_" + i, cleared: false
    };
    world.gates.push(gate);
    world.units.push({
      id: gate.guardUnitId, name: "關將·" + gate.name, faction: "red",
      isBoss: true, isGatekeeper: true, gateId: gate.id,
      x: gate.x, y: gate.y, hp: 150, maxHp: 150, atk: 21,
      speed: 0, path: [], targetBaseId: null, clashTimer: 0
    });
  }
}

function findBlockingGate(unit, x, y) {
  return (world.gates || []).find(g => !g.cleared && unit.faction !== g.faction &&
    Math.hypot(x - g.x, y - g.y) < g.radius + 7) || null;
}

function stepSimulation(dt) {
  if (paused || world.status !== "playing") return;
  const scaledDt = dt * simSpeed;
  world.battleTime += scaledDt;

  if (invalidClickMarker) {
    invalidClickMarker.ttl -= scaledDt;
    if (invalidClickMarker.ttl <= 0) invalidClickMarker = null;
  }

  clashEffects = clashEffects.filter(fx => {
    fx.ttl -= scaledDt;
    return fx.ttl > 0;
  });

  for (const u of world.units) {
    if (u.hp <= 0) continue;
    if (u.clashTimer > 0) {
      u.clashTimer -= scaledDt;
      continue;
    }

    if (u.path && u.path.length > 0) {
      const wp = u.path[0];
      const dx = wp.x - u.x;
      const dy = wp.y - u.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 6) {
        u.path.shift();
      } else {
        const step = Math.min(dist, u.speed * scaledDt);
        const blockingGate = findBlockingGate(u, u.x + dx / dist * step, u.y + dy / dist * step);
        if (blockingGate) {
          const gx = u.x - blockingGate.x, gy = u.y - blockingGate.y;
          const gd = Math.hypot(gx, gy) || 1;
          if (gd > 15) {
            u.x = blockingGate.x + gx / gd * 15;
            u.y = blockingGate.y + gy / gd * 15;
          }
          continue;
        }
        const moved = moveUnitWithCollision(u, (dx / dist) * step, (dy / dist) * step);
        if (!moved) {
          u.path = computeRoadPath(u.x, u.y, wp.x, wp.y);
        }
      }
    } else if (u.faction === "red" && !u.isGarrison && !u.isGatekeeper) {
      const candidates = world.bases.filter(b => b.faction !== u.faction);
      if (candidates.length > 0) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        commandUnitToBase(u, pick);
      }
    }
  }

  for (let i = 0; i < world.units.length; i++) {
    const a = world.units[i];
    if (a.hp <= 0) continue;
    for (let j = i + 1; j < world.units.length; j++) {
      const b = world.units[j];
      if (b.hp <= 0 || a.faction === b.faction) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 18 && a.clashTimer <= 0 && b.clashTimer <= 0) {
        a.clashTimer = 0.75;
        b.clashTimer = 0.75;
        b.hp = Math.max(0, b.hp - a.atk * 0.65);
        a.hp = Math.max(0, a.hp - b.atk * 0.65);
        clashEffects.push({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, ttl: 0.45 });
        if (b.hp === 0) {
          addLog(`${a.name} 擊退了敵將 ${b.name}！`, b.x, b.y);
        } else if (a.hp === 0) {
          addLog(`${b.name} 擊退了 ${a.name}！`, a.x, a.y);
        }
      }
    }
  }

  for (const gate of (world.gates || [])) {
    if (gate.cleared) continue;
    const guard = world.units.find(u => u.id === gate.guardUnitId);
    if (!guard || guard.hp <= 0) {
      gate.cleared = true;
      addLog("關卡「" + gate.name + "」守將敗退，通道開放！", gate.x, gate.y);
    }
  }

  for (const base of world.bases) {
    let blueCount = 0, redCount = 0;
    for (const u of world.units) {
      if (u.hp <= 0) continue;
      if (Math.hypot(u.x - base.x, u.y - base.y) <= base.radius + 14) {
        if (u.faction === "blue") blueCount++;
        else if (u.faction === "red") redCount++;
      }
    }
    const commander = base.commanderUnitId ? world.units.find(u => u.id === base.commanderUnitId && u.hp > 0) : null;
    if (blueCount > 0 && redCount === 0 && base.faction !== "blue" && !commander) {
      base.captureProgress = Math.min(100, (base.captureProgress || 0) + 100 / (base.captureRequired || 12) * scaledDt);
      if (base.captureProgress >= 100) {
        base.faction = "blue"; base.hp = 100; base.captureProgress = 100;
        addLog("我方完成佔領「" + base.name + "」！", base.x, base.y);
      }
    } else if (redCount > 0 && blueCount === 0 && base.faction !== "red" && !commander) {
      base.captureProgress = Math.min(100, (base.captureProgress || 0) + 100 / (base.captureRequired || 12) * scaledDt);
      if (base.captureProgress >= 100) {
        base.faction = "red"; base.hp = 100; base.captureProgress = 100;
        addLog("敵軍完成佔領「" + base.name + "」！", base.x, base.y);
      }
    } else if (blueCount > 0 && redCount > 0) {
      // 交戰中佔領暫停。
    } else {
      base.captureProgress = Math.max(0, (base.captureProgress || 0) - 2.5 * scaledDt);
    }
  }

  updateMoraleAndVictory();
  if (selectedBaseId) refreshInspector();
}

let terrainTextureCache = null;
let terrainTextureSeed = null;

function getTerrainTexture() {
  if (terrainTextureCache && terrainTextureSeed === world.seed) return terrainTextureCache;

  // 以連續高度場建立山地：山脊、坡面、侵蝕溝與谷地先於道路存在。
  const tex = document.createElement("canvas");
  tex.width = 400;
  tex.height = 450;
  const w = tex.width, h = tex.height;
  const tctx = tex.getContext("2d");
  const img = tctx.createImageData(w, h);
  const heights = new Float32Array(w * h);
  const paths = [];
  const ridgeSegments = [];
  for (const ridge of (world.terrainRidges || [])) {
    for (let i = 0; i < ridge.points.length - 1; i++) {
      const p = ridge.points[i], q = ridge.points[i + 1];
      ridgeSegments.push({
        x1: p.x * w / MAP_W, y1: p.y * h / MAP_H,
        x2: q.x * w / MAP_W, y2: q.y * h / MAP_H,
        width: ridge.width * w / MAP_W, strength: ridge.strength
      });
    }
  }

  for (const edge of world.edges) {
    for (let i = 0; i < edge.pts.length - 1; i++) {
      const p = edge.pts[i], q = edge.pts[i + 1];
      paths.push([
        p.x * w / MAP_W, p.y * h / MAP_H,
        q.x * w / MAP_W, q.y * h / MAP_H,
        (p.r + q.r) * 0.5 * w / MAP_W
      ]);
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const wx = x / w * MAP_W;
      const wy = y / h * MAP_H;

      // 低頻扭曲讓山脈不呈現規則平行條紋。
      const warpX = (fbm(x * 0.009, y * 0.009, world.seed + 501, 4) - 0.5) * 82;
      const warpY = (fbm(x * 0.009, y * 0.009, world.seed + 809, 4) - 0.5) * 82;
      const nx = (wx + warpX) * 0.014;
      const ny = (wy + warpY) * 0.014;

      const continental = fbm(nx, ny, world.seed + 811, 5);
      const ridgeSource = fbm(nx * 0.82 + 17.3, ny * 0.82 - 9.7, world.seed + 1291, 5);
      const ridge = 1 - Math.abs(ridgeSource * 2 - 1);
      const ridgeSharp = Math.pow(Math.max(0, ridge), 1.65);
      const folded = fbm(nx * 1.9 - 31, ny * 1.9 + 23, world.seed + 1877, 4);
      const detail = fbm(nx * 5.1, ny * 5.1, world.seed + 2201, 3);

      // 多尺度山體：寬廣高地 + 收窄山脊 + 破碎岩層。
      let elevation = continental * 0.28 +
        ridgeSharp * 0.28 +
        folded * 0.14 +
        detail * 0.06;

      // 山脊距離場形成連續山體主輪廓，肩坡向兩側谷地自然過渡。
      let mountainMass = 0;
      for (const ridge of ridgeSegments) {
        const dx = ridge.x2 - ridge.x1, dy = ridge.y2 - ridge.y1;
        const lenSq = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - ridge.x1) * dx + (y - ridge.y1) * dy) / lenSq));
        const d = Math.hypot(x - (ridge.x1 + dx * t), y - (ridge.y1 + dy * t));
        const core = Math.exp(-Math.pow(d / Math.max(2, ridge.width), 2) * 1.35);
        const shoulder = Math.exp(-Math.pow(d / Math.max(3, ridge.width * 2.7), 2) * 0.72);
        mountainMass = Math.max(mountainMass, (core * 0.72 + shoulder * 0.28) * ridge.strength);
      }
      elevation += mountainMass * 0.78;

      // 局部侵蝕切出不規則山坳，避免像棋盤或同心圓。
      const erosionNoise = fbm(nx * 2.7 + 41, ny * 2.7 - 19, world.seed + 2711, 3);
      const gullies = Math.pow(Math.max(0, 0.52 - erosionNoise), 2) * 0.62;
      elevation -= gullies;

      // 只把道路當作地形中的低谷切口，而不是把道路當成地形本身。
      let nearest = 1e6;
      let valleyWidth = 0;
      for (const seg of paths) {
        const dx = seg[2] - seg[0], dy = seg[3] - seg[1];
        const ll = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - seg[0]) * dx + (y - seg[1]) * dy) / ll));
        const d = Math.hypot(x - (seg[0] + dx * t), y - (seg[1] + dy * t));
        if (d < nearest) {
          nearest = d;
          valleyWidth = seg[4] * 0.72;
        }
      }
      const valley = valleyWidth > 0
        ? Math.exp(-Math.pow(nearest / Math.max(2, valleyWidth * 2.15), 2))
        : 0;
      elevation -= valley * 0.23;

      // 地圖外緣稍微抬高，形成自然山壁邊界而非平坦畫布邊。
      const edgeDist = Math.min(wx, MAP_W - wx, wy, MAP_H - wy);
      const rim = Math.max(0, 1 - edgeDist / 115);
      elevation += rim * (0.08 + ridgeSharp * 0.08);

      heights[y * w + x] = elevation;
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const e = heights[i];
      const left = heights[y * w + Math.max(0, x - 1)];
      const right = heights[y * w + Math.min(w - 1, x + 1)];
      const up = heights[Math.max(0, y - 1) * w + x];
      const down = heights[Math.min(h - 1, y + 1) * w + x];

      const sx = (right - left) * 2.8;
      const sy = (down - up) * 3.4;
      const slope = Math.hypot(sx, sy);
      const light = Math.max(0.43, Math.min(1.48, 1.02 - sx * 1.8 - sy * 2.0));

      // 高處偏冷灰岩，低處偏深褐土；陡坡額外顯出裸岩。
      const normalized = Math.max(0, Math.min(1, (e - 0.30) * 1.95));
      const rockNoise = fbm(x * 0.105, y * 0.105, world.seed + 3011, 2);
      const strata = Math.pow(Math.max(0, 1 - Math.abs((e * 24 + rockNoise * 0.7) % 1 - 0.5) * 2), 9);
      const cliff = Math.max(0, Math.min(1, (slope - 0.075) * 3.1));
      const grain = (rockNoise - 0.5) * 13;

      let r = 13 + normalized * 42 + cliff * 27 + strata * 10 + grain;
      let g = 17 + normalized * 40 + cliff * 25 + strata * 9 + grain * 0.82;
      let b = 14 + normalized * 35 + cliff * 22 + strata * 7 + grain * 0.58;

      // 山脊迎光面有灰褐色岩面，背光坡保持深色。
      const crest = Math.max(0, Math.min(1, (e - 0.58) * 2.5));
      r += crest * 10;
      g += crest * 9;
      b += crest * 7;

      const p = i * 4;
      img.data[p] = Math.max(5, Math.min(255, r * light));
      img.data[p + 1] = Math.max(7, Math.min(255, g * light));
      img.data[p + 2] = Math.max(5, Math.min(255, b * light));
      img.data[p + 3] = 255;
    }
  }

  tctx.putImageData(img, 0, 0);
  terrainTextureCache = tex;
  terrainTextureSeed = world.seed;
  return tex;
}

let terrainSdfCache = null;
let terrainSdfSeed = null;

// 將據點與山道轉成連續距離場，使用使用者提供的 SDF + 分形侵蝕方法。
function getTerrainSdfTexture() {
  if (terrainSdfCache && terrainSdfSeed === world.seed) return terrainSdfCache;

  // 與原始生成器一致：所有距離、半徑、侵蝕幅度都使用世界座標(px)，
  // 最後才縮小到 400x450 紋理，避免噪聲侵蝕比例錯誤。
  const width = 400;
  const height = 450;
  const tex = document.createElement("canvas");
  tex.width = width;
  tex.height = height;
  const tctx = tex.getContext("2d");
  const image = tctx.createImageData(width, height);
  const data = image.data;
  const sdf = new Float32Array(width * height);
  const segments = [];

  for (const route of [...world.edges.map(edge => edge.pts), ...world.spurs.map(spur => spur.pts)]) {
    for (let i = 0; i < route.length - 1; i++) {
      const a = route[i];
      const b = route[i + 1];
      const pad = Math.max(a.r, b.r) + 30;
      segments.push({
        x0: a.x, y0: a.y, x1: b.x, y1: b.y,
        r0: a.r, r1: b.r,
        dx: b.x - a.x, dy: b.y - a.y,
        lenSq: (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1,
        minX: Math.min(a.x, b.x) - pad,
        maxX: Math.max(a.x, b.x) + pad,
        minY: Math.min(a.y, b.y) - pad,
        maxY: Math.max(a.y, b.y) + pad
      });
    }
  }

  const baseShapes = world.bases.map(base => ({
    x: base.x,
    y: base.y,
    radius: base.radius || 26,
    minX: base.x - (base.radius || 26) - 24,
    maxX: base.x + (base.radius || 26) + 24,
    minY: base.y - (base.radius || 26) - 24,
    maxY: base.y + (base.radius || 26) + 24
  }));

  // 空間分桶：每個 SDF 像素只檢查附近的路段與據點，避免手機重生時
  // 對全圖每一個像素反覆掃描所有折線段。
  const binSize = 64;
  const binCols = Math.ceil(MAP_W / binSize);
  const binRows = Math.ceil(MAP_H / binSize);
  const segmentBins = Array.from({ length: binCols * binRows }, () => []);
  const baseBins = Array.from({ length: binCols * binRows }, () => []);
  const addToBins = (item, bins, minX, minY, maxX, maxY) => {
    const x0 = Math.max(0, Math.min(binCols - 1, Math.floor(minX / binSize)));
    const y0 = Math.max(0, Math.min(binRows - 1, Math.floor(minY / binSize)));
    const x1 = Math.max(0, Math.min(binCols - 1, Math.floor(maxX / binSize)));
    const y1 = Math.max(0, Math.min(binRows - 1, Math.floor(maxY / binSize)));
    for (let by = y0; by <= y1; by++) {
      for (let bx = x0; bx <= x1; bx++) bins[by * binCols + bx].push(item);
    }
  };
  segments.forEach((seg, index) => addToBins(index, segmentBins, seg.minX, seg.minY, seg.maxX, seg.maxY));
  baseShapes.forEach((base, index) => addToBins(index, baseBins, base.minX, base.minY, base.maxX, base.maxY));

  for (let y = 0; y < height; y++) {
    const wy = y * MAP_H / height;
    for (let x = 0; x < width; x++) {
      const wx = x * MAP_W / width;
      let minDistance = 9999;
      const binX = Math.min(binCols - 1, Math.floor(wx / binSize));
      const binY = Math.min(binRows - 1, Math.floor(wy / binSize));
      const binIndex = binY * binCols + binX;

      for (const baseIndex of baseBins[binIndex]) {
        const base = baseShapes[baseIndex];
        if (wx < base.minX || wx > base.maxX || wy < base.minY || wy > base.maxY) continue;
        const d = Math.hypot(wx - base.x, wy - base.y) - base.radius;
        if (d < minDistance) minDistance = d;
      }

      for (const segmentIndex of segmentBins[binIndex]) {
        const seg = segments[segmentIndex];
        if (wx < seg.minX || wx > seg.maxX || wy < seg.minY || wy > seg.maxY) continue;
        let t = ((wx - seg.x0) * seg.dx + (wy - seg.y0) * seg.dy) / seg.lenSq;
        t = Math.max(0, Math.min(1, t));
        const radius = seg.r0 + (seg.r1 - seg.r0) * t;
        const d = Math.hypot(wx - (seg.x0 + t * seg.dx), wy - (seg.y0 + t * seg.dy)) - radius;
        if (d < minDistance) minDistance = d;
      }

      // 三層不同尺度侵蝕：大尺度切出峽谷輪廓，中尺度形成岩壁凹凸，
      // 高頻細節打碎過度平滑的邊緣；振幅保持在道路寬度可承受範圍。
      const erosion =
        (fbm(wx * 0.025, wy * 0.025, world.seed + 77, 3) - 0.5) * 18 +
        (fbm(wx * 0.088, wy * 0.088, world.seed + 179, 2) - 0.5) * 7 +
        (fbm(wx * 0.24, wy * 0.24, world.seed + 281, 2) - 0.5) * 3;
      const distance = minDistance + erosion;
      const index = y * width + x;
      sdf[index] = distance;

      const p = index * 4;
      const grain = (fbm(wx * 0.45, wy * 0.45, world.seed + 997, 2) - 0.5) * 14;
      if (distance <= 0) {
        const contour = Math.sin(distance * 0.65) > 0.72 ? -8 : 0;
        if (distance > -2.3) {
          data[p] = 179 + grain; data[p + 1] = 173 + grain; data[p + 2] = 160 + grain;
        } else if (distance > -6.5) {
          data[p] = 212 + grain * 0.8; data[p + 1] = 207 + grain * 0.8; data[p + 2] = 195 + grain * 0.8;
        } else {
          data[p] = 229 + grain * 0.6 + contour;
          data[p + 1] = 224 + grain * 0.6 + contour;
          data[p + 2] = 214 + grain * 0.6 + contour;
        }
        data[p + 3] = 255;
      } else if (distance < 10.5) {
        const alpha = Math.max(0, Math.round((1 - distance / 10.5) * 165));
        data[p] = 14; data[p + 1] = 14; data[p + 2] = 10; data[p + 3] = alpha;
      } else {
        data[p + 3] = 0;
      }
    }
  }

  // 重要：畫面上的可通行地形與戰鬥碰撞網格共用同一份 SDF，
  // 不再讓「看得到的山徑」和「實際能走的格子」各自計算。
  const nextGrid = Array.from({ length: GRID_ROWS }, () => new Uint8Array(GRID_COLS));
  for (let gy = 0; gy < GRID_ROWS; gy++) {
    const wy = (gy + 0.5) * MAP_H / GRID_ROWS;
    const sy = Math.max(0, Math.min(height - 1, Math.floor(wy * height / MAP_H)));
    for (let gx = 0; gx < GRID_COLS; gx++) {
      const wx = (gx + 0.5) * MAP_W / GRID_COLS;
      const sx = Math.max(0, Math.min(width - 1, Math.floor(wx * width / MAP_W)));
      nextGrid[gy][gx] = sdf[sy * width + sx] <= 0 ? 1 : 0;
    }
  }
  world.walkableGrid = nextGrid;

  tctx.putImageData(image, 0, 0);
  terrainSdfCache = tex;
  terrainSdfSeed = world.seed;
  return tex;
}

function traceSmoothPath(targetCtx, pts) {
  if (!pts || pts.length < 2) return;
  targetCtx.beginPath();
  targetCtx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5;
    targetCtx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  targetCtx.lineTo(last.x, last.y);
}

function drawValleyRibbon(targetCtx, pts, scale = 1) {
  if (!pts || pts.length < 2) return;

  // 以不規則面域呈現谷地，不再用多層 stroke 畫成一條圓管。
  const makeBank = (factor, roughness, salt) => {
    const left = [];
    const right = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const before = pts[Math.max(0, i - 1)];
      const after = pts[Math.min(pts.length - 1, i + 1)];
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const along = hash2D(i, salt, world.seed + 1709) - 0.5;
      const wave = Math.sin(i * 1.73 + salt) * 0.10;
      const half = p.r * factor * scale * (1 + along * roughness + wave);
      left.push({ x: p.x + nx * half, y: p.y + ny * half });
      right.push({ x: p.x - nx * half, y: p.y - ny * half });
    }
    return left.concat(right.reverse());
  };

  const fillBank = (factor, roughness, color, salt) => {
    const polygon = makeBank(factor, roughness, salt);
    targetCtx.beginPath();
    targetCtx.moveTo(polygon[0].x, polygon[0].y);
    for (let i = 1; i < polygon.length; i++) {
      targetCtx.lineTo(polygon[i].x, polygon[i].y);
    }
    targetCtx.closePath();
    targetCtx.fillStyle = color;
    targetCtx.fill();
  };

  targetCtx.save();
  targetCtx.lineJoin = "round";
  targetCtx.lineCap = "round";

  // 谷地只保留窄幅侵蝕坡，不再形成粗大的連續管狀帶。
  targetCtx.shadowColor = "rgba(0,0,0,0.48)";
  targetCtx.shadowBlur = 9;
  fillBank(1.62, 0.52, "rgba(9,12,9,0.48)", 11);
  targetCtx.shadowBlur = 0;

  // 不規則裸土肩坡；兩側粗細起伏，融入周圍山體。
  fillBank(1.20, 0.48, "rgba(72,65,48,0.54)", 23);
  fillBank(0.82, 0.38, "rgba(112,96,67,0.52)", 37);

  // 真正可辨識的行軍小徑縮窄到谷底中央。
  const first = pts[0], last = pts[pts.length - 1];
  const roadGrad = targetCtx.createLinearGradient(first.x, first.y, last.x, last.y);
  roadGrad.addColorStop(0, "rgba(105,94,72,0.44)");
  roadGrad.addColorStop(0.48, "rgba(151,132,96,0.52)");
  roadGrad.addColorStop(1, "rgba(91,82,64,0.42)");
  fillBank(0.48, 0.30, roadGrad, 67);

  // 稀疏碎石沿谷底散落，避免形成整齊的中線。
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const chance = hash2D(i, 83, world.seed + 2903);
    if (chance < 0.42) continue;
    const side = hash2D(i, 97, world.seed + 2903) > 0.5 ? 1 : -1;
    const before = pts[i - 1], after = pts[i + 1];
    const dx = after.x - before.x, dy = after.y - before.y;
    const len = Math.hypot(dx, dy) || 1;
    const offset = side * p.r * (0.28 + chance * 0.65);
    const rx = p.x - dy / len * offset;
    const ry = p.y + dx / len * offset;
    const radius = 0.7 + chance * 1.5;
    targetCtx.fillStyle = chance > 0.72 ? "rgba(205,190,151,0.30)" : "rgba(30,29,23,0.30)";
    targetCtx.beginPath();
    targetCtx.ellipse(rx, ry, radius * 1.5, radius, chance * 5, 0, Math.PI * 2);
    targetCtx.fill();
  }
  targetCtx.restore();
}
function drawFortress(targetCtx, base) {
  const factionColor = base.faction === "blue" ? "#5d9cff" : base.faction === "red" ? "#ed7770" : "#c5bdab";
  const size = base.isHQ ? 19 : 13;
  const x = base.x;
  const y = base.y;
  targetCtx.save();

  const glow = targetCtx.createRadialGradient(x, y, 2, x, y, base.isHQ ? 76 : 43);
  if (base.faction === "blue") {
    glow.addColorStop(0, "rgba(75,137,255,0.36)");
    glow.addColorStop(1, "rgba(75,137,255,0)");
  } else if (base.faction === "red") {
    glow.addColorStop(0, "rgba(242,105,96,0.36)");
    glow.addColorStop(1, "rgba(242,105,96,0)");
  } else {
    glow.addColorStop(0, "rgba(220,210,187,0.18)");
    glow.addColorStop(1, "rgba(220,210,187,0)");
  }
  targetCtx.fillStyle = glow;
  targetCtx.beginPath();
  targetCtx.ellipse(x, y, base.isHQ ? 62 : 38, base.isHQ ? 48 : 30, -0.18, 0, Math.PI * 2);
  targetCtx.fill();

  // 不規則城寨腹地，取代原本的圓形據點。
  const sides = 11;
  targetCtx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const wobble = 0.82 + hash2D(i, Math.round(y), world.seed + Math.round(x)) * 0.36;
    const rx = (base.isHQ ? 48 : 27) * wobble;
    const ry = (base.isHQ ? 35 : 20) * wobble;
    const px = x + Math.cos(a) * rx;
    const py = y + Math.sin(a) * ry;
    if (i === 0) targetCtx.moveTo(px, py);
    else targetCtx.lineTo(px, py);
  }
  targetCtx.closePath();
  targetCtx.fillStyle = base.faction === "blue" ? "rgba(100,145,255,0.20)" :
    base.faction === "red" ? "rgba(242,112,104,0.20)" : "rgba(224,216,195,0.13)";
  targetCtx.fill();
  targetCtx.strokeStyle = factionColor;
  targetCtx.lineWidth = base.isHQ ? 2 : 1.4;
  targetCtx.stroke();

  // 城門與城樓圖示。
  targetCtx.translate(x, y);
  targetCtx.fillStyle = "#e9e4d7";
  targetCtx.strokeStyle = factionColor;
  targetCtx.lineWidth = 2;
  targetCtx.beginPath();
  targetCtx.moveTo(-size * 0.72, -size * 0.48);
  targetCtx.lineTo(-size * 0.72, size * 0.48);
  targetCtx.lineTo(size * 0.72, size * 0.48);
  targetCtx.lineTo(size * 0.72, -size * 0.48);
  targetCtx.lineTo(size * 0.38, -size * 0.48);
  targetCtx.lineTo(size * 0.38, -size * 0.82);
  targetCtx.lineTo(0, -size * 0.82);
  targetCtx.lineTo(0, -size * 0.48);
  targetCtx.closePath();
  targetCtx.fill();
  targetCtx.stroke();
  targetCtx.fillStyle = "#26302a";
  targetCtx.fillRect(-size * 0.17, size * 0.05, size * 0.34, size * 0.43);
  targetCtx.fillStyle = factionColor;
  targetCtx.fillRect(-size * 0.12, -size * 1.12, size * 0.24, size * 0.42);
  targetCtx.beginPath();
  targetCtx.moveTo(size * 0.12, -size * 1.1);
  targetCtx.lineTo(size * 0.72, -size * 0.92);
  targetCtx.lineTo(size * 0.12, -size * 0.73);
  targetCtx.closePath();
  targetCtx.fill();
  targetCtx.restore();

  targetCtx.save();
  targetCtx.font = base.isHQ ? "bold 12px sans-serif" : "bold 10px sans-serif";
  targetCtx.textAlign = "center";
  targetCtx.textBaseline = "top";
  const labelY = y + (base.isHQ ? 25 : 18);
  const width = targetCtx.measureText(base.name).width + 10;
  targetCtx.fillStyle = "rgba(8,11,9,0.78)";
  targetCtx.fillRect(x - width / 2, labelY, width, 15);
  targetCtx.fillStyle = "#f2eee3";
  targetCtx.fillText(base.name, x, labelY + 2);
  targetCtx.restore();

  if (world.objectiveBaseId === base.id) {
    targetCtx.save();
    targetCtx.strokeStyle = "#ff554b";
    targetCtx.lineWidth = 3;
    targetCtx.strokeRect(x - 48, y - 36, 96, 72);
    targetCtx.restore();
  }
}


let environmentDetailCache = null;
let environmentDetailSeed = null;

// 依 Seed 製作固定的環境景觀圖層；只生成一次，避免手機每幀重畫大量物件。
function getEnvironmentDetailTexture() {
  if (environmentDetailCache && environmentDetailSeed === world.seed) return environmentDetailCache;

  const layer = document.createElement("canvas");
  layer.width = MAP_W;
  layer.height = MAP_H;
  const g = layer.getContext("2d");
  const clearOfBases = (x, y, padding = 42) =>
    world.bases.every(base => Math.hypot(base.x - x, base.y - y) > base.radius + padding);

  // 森林群落：以群聚而非平均撒點，形成林帶與林間空地。
  for (let grove = 0; grove < 118; grove++) {
    const cx = 34 + hash2D(grove, 3, world.seed + 4101) * (MAP_W - 68);
    const cy = 34 + hash2D(grove, 7, world.seed + 4101) * (MAP_H - 68);
    const count = 3 + Math.floor(hash2D(grove, 11, world.seed + 4101) * 6);
    const spread = 13 + hash2D(grove, 17, world.seed + 4101) * 24;
    for (let n = 0; n < count; n++) {
      const angle = hash2D(grove * 13 + n, 19, world.seed + 4101) * Math.PI * 2;
      const distance = Math.sqrt(hash2D(grove * 13 + n, 23, world.seed + 4101)) * spread;
      const x = cx + Math.cos(angle) * distance;
      const y = cy + Math.sin(angle) * distance * 0.72;
      if (x < 8 || y < 8 || x > MAP_W - 8 || y > MAP_H - 8) continue;
      if (isWalkable(x, y) || !clearOfBases(x, y, 34)) continue;

      const size = 4.5 + hash2D(grove * 13 + n, 29, world.seed + 4101) * 5.5;
      const shade = hash2D(grove * 13 + n, 31, world.seed + 4101);
      g.save();
      g.globalAlpha = 0.58 + shade * 0.24;
      g.fillStyle = "#090f0b";
      g.beginPath();
      g.ellipse(x + 1.8, y + 3.2, size * 1.12, size * 0.78, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = shade > 0.5 ? "#263b2a" : "#1d3024";
      g.beginPath();
      g.arc(x, y, size, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = shade > 0.5 ? "rgba(102,125,77,0.52)" : "rgba(76,105,68,0.48)";
      g.beginPath();
      g.arc(x - size * 0.22, y - size * 0.28, size * 0.55, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "rgba(8,15,10,0.55)";
      g.fillRect(x - 1, y + size * 0.38, 2, size * 0.72);
      g.restore();
    }
  }

  // 岩石露頭：不規則石塊、裂縫與投影，沿山坡形成岩脊群。
  for (let rock = 0; rock < 230; rock++) {
    const x = 18 + hash2D(rock, 37, world.seed + 5201) * (MAP_W - 36);
    const y = 18 + hash2D(rock, 41, world.seed + 5201) * (MAP_H - 36);
    if (isWalkable(x, y) || !clearOfBases(x, y, 28)) continue;
    const radius = 2.5 + hash2D(rock, 43, world.seed + 5201) * 8.5;
    const sides = 5 + Math.floor(hash2D(rock, 47, world.seed + 5201) * 3);
    const rotation = hash2D(rock, 53, world.seed + 5201) * Math.PI;
    g.save();
    g.translate(x, y);
    g.rotate(rotation);
    g.fillStyle = "rgba(0,0,0,0.42)";
    g.beginPath();
    g.ellipse(2, radius * 0.55, radius * 1.35, radius * 0.72, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    for (let p = 0; p < sides; p++) {
      const a = p / sides * Math.PI * 2;
      const wobble = 0.72 + hash2D(rock, p + 61, world.seed + 5201) * 0.48;
      const px = Math.cos(a) * radius * wobble;
      const py = Math.sin(a) * radius * 0.72 * wobble;
      if (p === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
    g.fillStyle = "#4a4a3e";
    g.fill();
    g.strokeStyle = "rgba(166,158,132,0.36)";
    g.lineWidth = 1;
    g.stroke();
    g.beginPath();
    g.moveTo(-radius * 0.35, -radius * 0.15);
    g.lineTo(radius * 0.05, -radius * 0.48);
    g.lineTo(radius * 0.48, -radius * 0.12);
    g.strokeStyle = "rgba(194,184,153,0.25)";
    g.stroke();
    g.restore();
  }

  // 低矮灌木與枯草，讓森林之間不會出現大片空白。
  for (let bush = 0; bush < 360; bush++) {
    const x = 12 + hash2D(bush, 67, world.seed + 6301) * (MAP_W - 24);
    const y = 12 + hash2D(bush, 71, world.seed + 6301) * (MAP_H - 24);
    if (isWalkable(x, y) || !clearOfBases(x, y, 24)) continue;
    const size = 1.4 + hash2D(bush, 73, world.seed + 6301) * 3.2;
    g.fillStyle = hash2D(bush, 79, world.seed + 6301) > 0.5
      ? "rgba(93,103,59,0.48)" : "rgba(119,101,58,0.38)";
    g.beginPath();
    g.ellipse(x, y, size * 1.8, size * 0.72, hash2D(bush, 83, world.seed) * 3.14, 0, Math.PI * 2);
    g.fill();
  }

  // 少量古代石柱遺跡，作為遠離主路的地標，不遮擋城寨與行軍路線。
  for (let ruin = 0; ruin < 7; ruin++) {
    const x = 55 + hash2D(ruin, 89, world.seed + 7401) * (MAP_W - 110);
    const y = 55 + hash2D(ruin, 97, world.seed + 7401) * (MAP_H - 110);
    if (isWalkable(x, y) || !clearOfBases(x, y, 75)) continue;
    g.save();
    g.translate(x, y);
    g.rotate((hash2D(ruin, 101, world.seed) - 0.5) * 0.8);
    g.strokeStyle = "rgba(183,169,132,0.42)";
    g.lineWidth = 3;
    g.strokeRect(-13, -9, 26, 18);
    for (let pillar = 0; pillar < 3; pillar++) {
      const px = -10 + pillar * 10;
      g.fillStyle = "rgba(91,88,72,0.82)";
      g.fillRect(px, -12 - (pillar % 2) * 3, 4, 15);
      g.fillStyle = "rgba(190,178,145,0.35)";
      g.fillRect(px, -12 - (pillar % 2) * 3, 1, 13);
    }
    g.restore();
  }

  environmentDetailCache = layer;
  environmentDetailSeed = world.seed;
  return layer;
}

function drawMap(targetCtx = ctx, transparentBg = false) {
  const showCliff = document.getElementById("chk-cliff").checked;
  const showCollision = document.getElementById("chk-collision").checked;
  const showRoads = document.getElementById("chk-roads").checked;

  if (!transparentBg) {
    targetCtx.fillStyle = "#11150f";
    targetCtx.fillRect(0, 0, MAP_W, MAP_H);
    if (showCliff) {
      targetCtx.save();
      targetCtx.imageSmoothingEnabled = true;
      targetCtx.globalAlpha = 0.98;
      targetCtx.drawImage(getTerrainTexture(), 0, 0, MAP_W, MAP_H);
      targetCtx.drawImage(getTerrainSdfTexture(), 0, 0, MAP_W, MAP_H);
      targetCtx.drawImage(getEnvironmentDetailTexture(), 0, 0, MAP_W, MAP_H);
      targetCtx.restore();
      // 細碎岩面顆粒，讓背景不再是平塗色塊。
      targetCtx.save();
      for (let i = 0; i < 1700; i++) {
        const x = hash2D(i, 7, world.seed + 321) * MAP_W;
        const y = hash2D(i, 19, world.seed + 654) * MAP_H;
        const r = 0.35 + hash2D(i, 31, world.seed + 987) * 1.15;
        const a = 0.035 + hash2D(i, 43, world.seed + 159) * 0.10;
        targetCtx.fillStyle = "rgba(190,184,157," + a.toFixed(3) + ")";
        targetCtx.beginPath();
        targetCtx.ellipse(x, y, r * 1.8, r, hash2D(i, 53, world.seed) * 3.14, 0, Math.PI * 2);
        targetCtx.fill();
      }
      targetCtx.restore();
    }
  } else {
    targetCtx.clearRect(0, 0, MAP_W, MAP_H);
  }

  // 不再額外疊畫寬版道路帶；SDF 本身已經生成完整的自然峽谷通行面。
  // 顯示路網時只保留後方細線作戰術參考，避免再次形成管狀外觀。

  for (const gate of (world.gates || [])) {
    targetCtx.save();
    targetCtx.translate(gate.x, gate.y);
    targetCtx.rotate(0.22);
    targetCtx.fillStyle = gate.cleared ? "rgba(65,120,75,0.72)" : "rgba(105,48,37,0.94)";
    targetCtx.strokeStyle = gate.cleared ? "#9bd4a0" : "#e9a17d";
    targetCtx.lineWidth = 2;
    targetCtx.fillRect(-18, -5, 36, 10);
    targetCtx.strokeRect(-18, -5, 36, 10);
    if (!gate.cleared) {
      for (let x = -14; x <= 14; x += 9) { targetCtx.fillStyle = "#c9a77c"; targetCtx.fillRect(x - 2, -10, 4, 20); }
      targetCtx.fillStyle = "#d84b42"; targetCtx.beginPath(); targetCtx.moveTo(0, -12); targetCtx.lineTo(15, -8); targetCtx.lineTo(0, -3); targetCtx.closePath(); targetCtx.fill();
    } else { targetCtx.clearRect(-8, -7, 16, 14); }
    targetCtx.restore();
    targetCtx.save(); targetCtx.fillStyle = "#f1e7d0"; targetCtx.font = "bold 10px sans-serif"; targetCtx.textAlign = "center";
    targetCtx.fillText(gate.cleared ? "已開通" : gate.name, gate.x, gate.y - 19); targetCtx.restore();
  }
  for (const base of world.bases) {
    const guardAlive = base.commanderUnitId && world.units.some(u => u.id === base.commanderUnitId && u.hp > 0);
    const p = base.captureProgress || 0;
    if (guardAlive || p > 0) {
      targetCtx.save(); targetCtx.strokeStyle = guardAlive ? "#f0a34a" : "#67d5a0"; targetCtx.lineWidth = 3;
      targetCtx.beginPath(); targetCtx.arc(base.x, base.y, base.radius + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (guardAlive ? 1 : p / 100)); targetCtx.stroke(); targetCtx.restore();
    }
  }
  for (const base of world.bases) drawFortress(targetCtx, base);

  if (showCollision) {
    const cellW = MAP_W / GRID_COLS;
    const cellH = MAP_H / GRID_ROWS;
    for (let gy = 0; gy < GRID_ROWS; gy++) {
      for (let gx = 0; gx < GRID_COLS; gx++) {
        if (world.walkableGrid[gy][gx] === 1) {
          targetCtx.fillStyle = "rgba(34,197,94,0.22)";
          targetCtx.fillRect(gx * cellW, gy * cellH, cellW + 0.4, cellH + 0.4);
        }
      }
    }
  }

  if (showRoads) {
    targetCtx.save();
    targetCtx.strokeStyle = "rgba(22,20,16,0.42)";
    targetCtx.lineWidth = 1;
    for (const e of world.edges) {
      traceSmoothPath(targetCtx, e.pts);
      targetCtx.stroke();
    }
    for (const u of world.units) {
      if (u.hp <= 0 || !u.path || u.path.length === 0) continue;
      targetCtx.strokeStyle = u.isPlayer ? "#28e2e9" :
        (u.faction === "blue" ? "rgba(96,165,250,0.78)" : "rgba(248,113,113,0.72)");
      targetCtx.lineWidth = u.isPlayer ? 3 : 2;
      targetCtx.setLineDash([7, 5]);
      targetCtx.beginPath();
      targetCtx.moveTo(u.x, u.y);
      for (const wp of u.path) targetCtx.lineTo(wp.x, wp.y);
      targetCtx.stroke();
    }
    targetCtx.restore();
  }

  if (invalidClickMarker) {
    targetCtx.save();
    targetCtx.strokeStyle = "#f87171";
    targetCtx.lineWidth = 2.5;
    targetCtx.beginPath();
    targetCtx.arc(invalidClickMarker.x, invalidClickMarker.y, 14, 0, Math.PI * 2);
    targetCtx.stroke();
    targetCtx.restore();
  }

  for (const u of world.units) {
    if (u.hp <= 0) continue;
    targetCtx.save();
    targetCtx.translate(u.x, u.y);
    if (u.id === selectedUnitId) {
      targetCtx.strokeStyle = "#facc15";
      targetCtx.lineWidth = 3;
      targetCtx.beginPath();
      targetCtx.arc(0, 0, 16, 0, Math.PI * 2);
      targetCtx.stroke();
      targetCtx.fillStyle = "#facc15";
      targetCtx.font = "bold 9px sans-serif";
      targetCtx.textAlign = "center";
      targetCtx.fillText("已選", 0, 23);
    }
    if (u.isPlayer) {
      targetCtx.fillStyle = "#22d3ee";
      targetCtx.strokeStyle = "#083344";
      targetCtx.lineWidth = 2;
      targetCtx.beginPath();
      targetCtx.moveTo(0, -10);
      targetCtx.lineTo(8, 8);
      targetCtx.lineTo(0, 4);
      targetCtx.lineTo(-8, 8);
      targetCtx.closePath();
      targetCtx.fill();
      targetCtx.stroke();
    } else {
      targetCtx.fillStyle = u.faction === "blue" ? "#3b82f6" : "#ef4444";
      targetCtx.strokeStyle = "#ffffff";
      targetCtx.lineWidth = 1.6;
      targetCtx.beginPath();
      targetCtx.arc(0, 0, u.isBoss ? 8.5 : 6.5, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.stroke();
    }
    targetCtx.fillStyle = "#ffffff";
    targetCtx.font = "bold 10px sans-serif";
    targetCtx.textAlign = "center";
    targetCtx.fillText((u.isBoss ? "★" : "") + u.name, 0, -12);
    targetCtx.restore();
  }

  for (const fx of clashEffects) {
    targetCtx.save();
    targetCtx.strokeStyle = "#fde047";
    targetCtx.lineWidth = 2.5;
    targetCtx.beginPath();
    targetCtx.moveTo(fx.x - 9, fx.y - 9);
    targetCtx.lineTo(fx.x + 9, fx.y + 9);
    targetCtx.moveTo(fx.x + 9, fx.y - 9);
    targetCtx.lineTo(fx.x - 9, fx.y + 9);
    targetCtx.stroke();
    targetCtx.restore();
  }
}

function renderFrame() {
  const rect = viewport.getBoundingClientRect();
  ctx.save();
  ctx.clearRect(0, 0, rect.width, rect.height);
  ctx.translate(cam.x, cam.y);
  ctx.scale(cam.scale, cam.scale);
  drawMap(ctx, false);
  ctx.restore();
}

function refreshInspector() {
  const card = document.getElementById("inspector-card");
  const base = world.bases.find(b => b.id === selectedBaseId);
  if (!base) {
    card.style.display = "none";
    return;
  }
  card.style.display = "block";
  document.getElementById("insp-title").textContent = base.name;
  const fLabel = base.faction === "blue" ? "我方藍軍" : base.faction === "red" ? "敵方紅軍" : "中立據點";
  document.getElementById("insp-sub").textContent = `${fLabel} · 耐久 ${Math.round(base.hp)}%`;
  document.getElementById("insp-hp-bar").style.width = `${base.hp}%`;
  const guard = base.commanderUnitId ? world.units.find(u => u.id === base.commanderUnitId && u.hp > 0) : null;
  const captureInfo = document.getElementById("insp-capture");
  if (captureInfo) captureInfo.textContent = guard ? "守將：" + guard.name + "（擊敗後才能佔領）" :
    (base.faction === "blue" ? "我方已控制" : "佔領進度：" + Math.floor(base.captureProgress || 0) + "%");

  const nearby = world.units.filter(u => u.hp > 0 && Math.hypot(u.x - base.x, u.y - base.y) <= base.radius + 26);
  document.getElementById("insp-units").textContent = nearby.length ? `附近武將：${nearby.map(u => u.name).join("、")}` : "附近無武將駐守";

  const actBox = document.getElementById("insp-actions");
  actBox.innerHTML = "";

  const marchBtn = document.createElement("button");
  marchBtn.className = "primary";
  marchBtn.textContent = "➤ 命令所選部隊前往此據點";
  marchBtn.onclick = () => {
    const unit = selectedUnitId ? world.units.find(u => u.id === selectedUnitId && u.faction === "blue" && u.hp > 0) : null;
    const commander = unit || world.units.find(u => u.isPlayer && u.hp > 0);
    if (commander) {
      commandUnitToBase(commander, base);
      addLog(`${commander.name} 奉命前往「${base.name}」`, base.x, base.y);
    } else showToast("請先選擇我方部隊");
  };
  actBox.appendChild(marchBtn);

  const objBtn = document.createElement("button");
  objBtn.textContent = world.objectiveBaseId === base.id ? "◎ 取消戰略目標" : "◎ 設為戰略目標";
  objBtn.onclick = () => {
    world.objectiveBaseId = world.objectiveBaseId === base.id ? null : base.id;
    refreshInspector();
  };
  actBox.appendChild(objBtn);
}

document.querySelectorAll("#insp-factions button").forEach(btn => {
  btn.onclick = () => {
    const base = world.bases.find(b => b.id === selectedBaseId);
    if (!base) return;
    base.faction = btn.dataset.faction;
    base.hp = 100;
    addLog(`手動變更「${base.name}」勢力為 ${btn.textContent}`, base.x, base.y);
    updateMoraleAndVictory();
    refreshInspector();
  };
});

document.getElementById("insp-close").onclick = () => {
  selectedBaseId = null;
  document.getElementById("inspector-card").style.display = "none";
};

let isDragging = false;
let dragStart = { x: 0, y: 0 };
let camStart = { x: 0, y: 0 };
let movedDist = 0;
let pinchStartDist = 0;
let pinchStartScale = 1;

viewport.addEventListener("pointerdown", e => {
  if (e.target.closest("button") || e.target.closest(".floating-card")) return;
  isDragging = true;
  movedDist = 0;
  dragStart = { x: e.clientX, y: e.clientY };
  camStart = { x: cam.x, y: cam.y };
});

window.addEventListener("pointermove", e => {
  if (!isDragging) return;
  const dx = e.clientX - dragStart.x;
  const dy = e.clientY - dragStart.y;
  movedDist += Math.hypot(dx, dy);
  cam.x = camStart.x + dx;
  cam.y = camStart.y + dy;
});

window.addEventListener("pointerup", e => {
  if (!isDragging) return;
  isDragging = false;
  if (movedDist < 8) {
    const rect = viewport.getBoundingClientRect();
    const wpt = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    const clickedUnit = world.units
      .filter(u => u.hp > 0 && u.faction === "blue" && !u.isGarrison && !u.isGatekeeper)
      .sort((a, b) => Math.hypot(a.x - wpt.x, a.y - wpt.y) - Math.hypot(b.x - wpt.x, b.y - wpt.y))
      .find(u => Math.hypot(u.x - wpt.x, u.y - wpt.y) <= 19);
    if (clickedUnit) {
      selectedUnitId = clickedUnit.id;
      selectedBaseId = null;
      document.getElementById("inspector-card").style.display = "none";
      updateCommandHint();
      showToast(`已選擇 ${clickedUnit.name}，點選地圖下達行軍命令`);
    } else {
      const clickedBase = world.bases.find(b => Math.hypot(b.x - wpt.x, b.y - wpt.y) <= b.radius + 8);
      if (clickedBase) {
        selectedBaseId = clickedBase.id;
        refreshInspector();
      } else if (wpt.x >= 0 && wpt.y >= 0 && wpt.x <= MAP_W && wpt.y <= MAP_H) {
        const selected = selectedUnitId ? world.units.find(u => u.id === selectedUnitId && u.hp > 0 && u.faction === "blue") : null;
        if (selected) {
          commandUnitToPoint(selected, wpt.x, wpt.y);
          addLog(`${selected.name} 奉命向指定位置前進`, wpt.x, wpt.y);
        } else {
          showToast("請先點選一名藍軍部隊，再點選目的地");
        }
      }
    }
  }
});

viewport.addEventListener("touchstart", e => {
  if (e.touches.length === 2) {
    isDragging = false;
    pinchStartDist = Math.hypot(
      e.touches[0].clientX - e.touches[1].clientX,
      e.touches[0].clientY - e.touches[1].clientY
    );
    pinchStartScale = cam.scale;
  }
}, { passive: true });

viewport.addEventListener("touchmove", e => {
  if (e.touches.length === 2 && pinchStartDist > 0) {
    const d = Math.hypot(
      e.touches[0].clientX - e.touches[1].clientX,
      e.touches[0].clientY - e.touches[1].clientY
    );
    cam.scale = Math.max(0.35, Math.min(2.6, pinchStartScale * (d / pinchStartDist)));
  }
}, { passive: true });

function loadStage(idx, overrideSeed = null) {
  currentStageIdx = idx;
  const st = saveData.stages[idx];
  const cfg = Object.assign({}, st);
  if (overrideSeed !== null) cfg.seed = overrideSeed;
  world = generateBattlefield(cfg);
  setupBattleDefenses();
  terrainTextureCache = null;
  terrainTextureSeed = null;
  terrainSdfCache = null;
  terrainSdfSeed = null;
  selectedBaseId = null;
  selectedUnitId = null;
  logs = [];
  // 先建立 SDF 並同步碰撞網格，再替武將計算初始行軍路徑。
  getTerrainSdfTexture();
  refreshInspector();
  assignInitialOrders();
  updateMoraleAndVictory();
  document.getElementById("stage-tag").textContent = cfg.tag;
  document.getElementById("stage-name").textContent = `${cfg.name} (${world.archetypeLabel} #${world.seed})`;
  updateTopBattlePower();
  updateCommandHint("指揮：先點選藍軍部隊，再點目的地");
  addLog(`進入「${cfg.name}」，戰場原型：${world.archetypeLabel}。`);
}

document.getElementById("btn-pause").onclick = () => {
  paused = !paused;
  document.getElementById("btn-pause").textContent = paused ? "▶ 開始" : "⏸ 暫停";
};

document.getElementById("btn-speed").onclick = () => {
  simSpeed = simSpeed === 1 ? 2 : 1;
  document.getElementById("btn-speed").textContent = `${simSpeed}x`;
};

function createDifferentSeed(previousSeed) {
  const previous = Number(previousSeed) >>> 0;
  let next = previous;
  while (next === previous) {
    next = Math.floor(10000 + Math.random() * 89999);
  }
  return next;
}

function regenerateFromTopControls(forceNewSeed = false) {
  const seedInput = document.getElementById("top-seed");
  const archetypeInput = document.getElementById("top-archetype");
  const entered = Number(seedInput.value);
  const newSeed = forceNewSeed
    ? createDifferentSeed(world.seed)
    : (Number.isFinite(entered) && entered !== 0 ? (entered >>> 0) : createDifferentSeed(world.seed));
  const selectedArchetype = archetypeInput.value || world.archetype;
  const stage = saveData.stages[currentStageIdx];
  if (stage) {
    stage.archetype = selectedArchetype;
    stage.seed = newSeed;
    persistSave();
  }
  loadStage(currentStageIdx, newSeed);
  updateTopBattlePower();
  seedInput.value = String(world.seed);
  showToast(`已重新生成「${(ARCHETYPES[selectedArchetype] || ARCHETYPES.north_south).label}」戰場 #${world.seed}`);
}

document.getElementById("btn-regen").addEventListener("click", () => {
  regenerateFromTopControls(true);
});
document.getElementById("btn-generate-seed").addEventListener("click", () => {
  regenerateFromTopControls(false);
});

document.getElementById("btn-zoom-in").onclick = () => { cam.scale = Math.min(2.6, cam.scale * 1.18); };
document.getElementById("btn-zoom-out").onclick = () => { cam.scale = Math.max(0.35, cam.scale / 1.18); };
document.getElementById("btn-zoom-reset").onclick = resetCamera;

document.getElementById("toggle-panel-btn").onclick = () => {
  const body = document.getElementById("panel-body");
  const arrow = document.getElementById("panel-arrow");
  const isCollapsed = body.classList.toggle("collapsed");
  arrow.textContent = isCollapsed ? "▸" : "▾";
};

document.getElementById("log-toggle").onclick = () => {
  const hist = document.getElementById("log-history");
  const arrow = document.getElementById("log-arrow");
  const open = hist.style.display === "flex";
  hist.style.display = open ? "none" : "flex";
  arrow.textContent = open ? "▴" : "▾";
};

document.getElementById("btn-export-png").onclick = () => {
  const transparent = document.getElementById("chk-transparent-png").checked;
  const off = document.createElement("canvas");
  off.width = MAP_W;
  off.height = MAP_H;
  const octx = off.getContext("2d");
  drawMap(octx, transparent);
  const a = document.createElement("a");
  a.download = `dw_stage_${world.seed}${transparent ? "_transparent" : ""}.png`;
  a.href = off.toDataURL("image/png");
  a.click();
  showToast("已匯出 PNG 地圖");
};

document.getElementById("btn-export-json").onclick = () => {
  const payload = {
    seed: world.seed,
    archetype: world.archetype,
    gridCols: GRID_COLS,
    gridRows: GRID_ROWS,
    bases: world.bases,
    edges: world.edges.map(e => ({ from: e.from, to: e.to, pts: e.pts })),
    spurs: world.spurs,
    navNodes: world.navNodes,
    terrainConfig: world.terrainConfig,
    units: world.units,
    walkableGrid: world.walkableGrid.map(row => Array.from(row))
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.download = `dw_tactical_${world.seed}.json`;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("已匯出 JSON 尋路與戰局資料");
};

const modal = document.getElementById("modal-backdrop");
function renderStageModal() {
  const list = document.getElementById("stage-list");
  list.innerHTML = "";
  saveData.stages.forEach((st, idx) => {
    const card = document.createElement("div");
    card.className = "stage-card" + (saveData.cleared[st.id] ? " cleared" : "");
    card.innerHTML = `
      <div>
        <div style="font-weight:700;font-size:13px;">${st.tag} · ${st.name} ${saveData.cleared[st.id] ? "✓" : ""}</div>
        <div style="font-size:11px;color:var(--text-muted);">原型：${ARCHETYPES[st.archetype]?.label || st.archetype} · 種子 #${st.seed}</div>
      </div>
      <button class="primary" style="white-space:nowrap;">出戰</button>
    `;
    card.querySelector("button").onclick = () => {
      modal.style.display = "none";
      loadStage(idx, st.seed);
    };
    list.appendChild(card);
  });
}

document.getElementById("btn-campaign").onclick = () => {
  renderStageModal();
  modal.style.display = "flex";
};

document.getElementById("btn-close-modal").onclick = () => {
  modal.style.display = "none";
};

document.getElementById("btn-save-custom").onclick = () => {
  const name = (document.getElementById("custom-name").value || "自訂山谷奇襲戰").trim();
  const archetype = document.getElementById("custom-archetype").value;
  const rawSeed = document.getElementById("custom-seed").value.trim();
  const seed = rawSeed ? (Number(rawSeed) || Math.floor(10000 + Math.random() * 89999)) : Math.floor(10000 + Math.random() * 89999);

  const customIdx = saveData.stages.findIndex(s => s.custom);
  const customCfg = {
    id: "custom_1",
    tag: "自訂",
    name,
    archetype,
    seed,
    moraleBonus: 2,
    custom: true
  };
  if (customIdx >= 0) saveData.stages[customIdx] = customCfg;
  else saveData.stages.push(customCfg);
  persistSave();
  modal.style.display = "none";
  const targetIdx = saveData.stages.findIndex(s => s.custom);
  loadStage(targetIdx, seed);
  showToast(`已生成自訂關卡「${name}」`);
};

document.getElementById("btn-reset-save").onclick = () => {
  saveData = {
    cleared: {},
    stages: JSON.parse(JSON.stringify(DEFAULT_STAGES))
  };
  persistSave();
  renderStageModal();
  showToast("已清除戰役存檔");
};

let lastTs = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;
  stepSimulation(dt);
  renderFrame();
  requestAnimationFrame(loop);
}

window.addEventListener("resize", () => {
  resizeCanvas();
  resetCamera();
});

resizeCanvas();
resetCamera();
loadStage(0, saveData.stages[0].seed);
requestAnimationFrame(loop);