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
}

function assignInitialOrders() {
  const redBases = world.bases.filter(b => b.faction === "red" || b.faction === "neutral");
  const blueBases = world.bases.filter(b => b.faction === "blue" || b.faction === "neutral");

  world.units.forEach((u, idx) => {
    if (u.isPlayer) {
      const obj = world.bases.find(b => b.id === world.objectiveBaseId) || redBases[0];
      if (obj) commandUnitToBase(u, obj);
    } else if (u.faction === "blue") {
      const target = redBases[idx % Math.max(1, redBases.length)] || world.bases[1];
      if (target) commandUnitToBase(u, target);
    } else if (u.faction === "red") {
      const target = blueBases[idx % Math.max(1, blueBases.length)] || world.bases[0];
      if (target) commandUnitToBase(u, target);
    }
  });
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
        const moved = moveUnitWithCollision(u, (dx / dist) * step, (dy / dist) * step);
        if (!moved) {
          u.path = computeRoadPath(u.x, u.y, wp.x, wp.y);
        }
      }
    } else if (!u.isPlayer) {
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

  for (const base of world.bases) {
    let blueCount = 0, redCount = 0;
    for (const u of world.units) {
      if (u.hp <= 0) continue;
      if (Math.hypot(u.x - base.x, u.y - base.y) <= base.radius + 14) {
        if (u.faction === "blue") blueCount++;
        else if (u.faction === "red") redCount++;
      }
    }
    if (blueCount > 0 && redCount === 0 && base.faction !== "blue") {
      base.hp = Math.max(0, base.hp - 18 * blueCount * scaledDt);
      if (base.hp === 0) {
        base.faction = "blue";
        base.hp = 100;
        addLog(`我方成功攻占「${base.name}」！`, base.x, base.y);
      }
    } else if (redCount > 0 && blueCount === 0 && base.faction !== "red") {
      base.hp = Math.max(0, base.hp - 16 * redCount * scaledDt);
      if (base.hp === 0) {
        base.faction = "red";
        base.hp = 100;
        addLog(`「${base.name}」被敵軍奪取！`, base.x, base.y);
      }
    } else {
      base.hp = Math.min(100, base.hp + 5 * scaledDt);
    }
  }

  updateMoraleAndVictory();
  if (selectedBaseId) refreshInspector();
}

function drawMap(targetCtx = ctx, transparentBg = false) {
  const showCliff = document.getElementById("chk-cliff").checked;
  const showCollision = document.getElementById("chk-collision").checked;
  const showRoads = document.getElementById("chk-roads").checked;

  if (!transparentBg) {
    targetCtx.fillStyle = showCliff ? "#1a211b" : "#222923";
    targetCtx.fillRect(0, 0, MAP_W, MAP_H);
  } else {
    targetCtx.clearRect(0, 0, MAP_W, MAP_H);
  }

  for (const b of world.bases) {
    const grad = targetCtx.createRadialGradient(b.x, b.y, b.radius * 0.2, b.x, b.y, b.radius * 2.5);
    if (b.faction === "blue") {
      grad.addColorStop(0, "rgba(59, 130, 246, 0.34)");
      grad.addColorStop(1, "rgba(59, 130, 246, 0)");
    } else if (b.faction === "red") {
      grad.addColorStop(0, "rgba(239, 68, 68, 0.34)");
      grad.addColorStop(1, "rgba(239, 68, 68, 0)");
    } else {
      grad.addColorStop(0, "rgba(214, 198, 165, 0.14)");
      grad.addColorStop(1, "rgba(214, 198, 165, 0)");
    }
    targetCtx.fillStyle = grad;
    targetCtx.beginPath();
    targetCtx.arc(b.x, b.y, b.radius * 2.5, 0, Math.PI * 2);
    targetCtx.fill();
  }

  const drawPolylineRibbon = (pts, outerColor, innerColor, widthScale = 1.9) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];
      targetCtx.lineCap = "round";
      targetCtx.strokeStyle = outerColor;
      targetCtx.lineWidth = ((p1.r + p2.r) * 0.5) * widthScale;
      targetCtx.beginPath();
      targetCtx.moveTo(p1.x, p1.y);
      targetCtx.lineTo(p2.x, p2.y);
      targetCtx.stroke();

      targetCtx.strokeStyle = innerColor;
      targetCtx.lineWidth = ((p1.r + p2.r) * 0.5) * (widthScale * 0.68);
      targetCtx.beginPath();
      targetCtx.moveTo(p1.x, p1.y);
      targetCtx.lineTo(p2.x, p2.y);
      targetCtx.stroke();
    }
  };

  for (const sp of world.spurs) {
    drawPolylineRibbon(sp.pts, "#6b665c", "#dfd6c3", 1.55);
  }
  for (const e of world.edges) {
    drawPolylineRibbon(e.pts, "#6e695f", "#e8e0cf", 1.75);
  }

  for (const b of world.bases) {
    targetCtx.fillStyle = "#efe8d8";
    targetCtx.beginPath();
    targetCtx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    targetCtx.fill();

    targetCtx.lineWidth = 2.5;
    targetCtx.strokeStyle = b.faction === "blue" ? "#2563eb" : b.faction === "red" ? "#dc2626" : "#78716c";
    targetCtx.stroke();

    if (world.objectiveBaseId === b.id) {
      targetCtx.save();
      targetCtx.strokeStyle = "#facc15";
      targetCtx.setLineDash([5, 4]);
      targetCtx.lineWidth = 2;
      targetCtx.beginPath();
      targetCtx.arc(b.x, b.y, b.radius + 7, 0, Math.PI * 2);
      targetCtx.stroke();
      targetCtx.restore();
    }

    targetCtx.fillStyle = "#111827";
    targetCtx.font = "bold 11px sans-serif";
    targetCtx.textAlign = "center";
    targetCtx.fillText(b.name, b.x, b.y + b.radius + 13);
  }

  if (showCollision) {
    const cellW = MAP_W / GRID_COLS;
    const cellH = MAP_H / GRID_ROWS;
    for (let gy = 0; gy < GRID_ROWS; gy++) {
      for (let gx = 0; gx < GRID_COLS; gx++) {
        if (world.walkableGrid[gy][gx] === 1) {
          targetCtx.fillStyle = "rgba(34, 197, 94, 0.24)";
          targetCtx.fillRect(gx * cellW, gy * cellH, cellW + 0.4, cellH + 0.4);
        }
      }
    }
  }

  if (showRoads) {
    targetCtx.save();
    targetCtx.strokeStyle = "rgba(120, 113, 108, 0.35)";
    targetCtx.lineWidth = 1;
    for (const e of world.edges) {
      targetCtx.beginPath();
      e.pts.forEach((p, idx) => idx === 0 ? targetCtx.moveTo(p.x, p.y) : targetCtx.lineTo(p.x, p.y));
      targetCtx.stroke();
    }

    for (const u of world.units) {
      if (u.hp <= 0 || !u.path || u.path.length === 0) continue;
      targetCtx.strokeStyle = u.isPlayer ? "#22d3ee" : (u.faction === "blue" ? "rgba(96,165,250,0.65)" : "rgba(248,113,113,0.55)");
      targetCtx.lineWidth = u.isPlayer ? 2.5 : 1.5;
      targetCtx.setLineDash([5, 4]);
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

  const nearby = world.units.filter(u => u.hp > 0 && Math.hypot(u.x - base.x, u.y - base.y) <= base.radius + 26);
  document.getElementById("insp-units").textContent = nearby.length ? `附近武將：${nearby.map(u => u.name).join("、")}` : "附近無武將駐守";

  const actBox = document.getElementById("insp-actions");
  actBox.innerHTML = "";

  const marchBtn = document.createElement("button");
  marchBtn.className = "primary";
  marchBtn.textContent = "➤ 玩家進軍此據點";
  marchBtn.onclick = () => {
    const player = world.units.find(u => u.isPlayer);
    if (player) {
      commandUnitToBase(player, base);
      addLog(`玩家下令進軍「${base.name}」`, base.x, base.y);
    }
  };
  actBox.appendChild(marchBtn);

  const allyBtn = document.createElement("button");
  allyBtn.textContent = "⚑ 派遣友軍前往";
  allyBtn.onclick = () => {
    const allies = world.units.filter(u => !u.isPlayer && u.faction === "blue" && u.hp > 0);
    allies.forEach(a => commandUnitToBase(a, base));
    addLog(`已派遣友軍前往「${base.name}」支援`, base.x, base.y);
  };
  actBox.appendChild(allyBtn);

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
    const clickedBase = world.bases.find(b => Math.hypot(b.x - wpt.x, b.y - wpt.y) <= b.radius + 8);
    if (clickedBase) {
      selectedBaseId = clickedBase.id;
      refreshInspector();
    } else if (wpt.x >= 0 && wpt.y >= 0 && wpt.x <= MAP_W && wpt.y <= MAP_H) {
      const player = world.units.find(u => u.isPlayer);
      if (player) {
        commandUnitToPoint(player, wpt.x, wpt.y);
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
  selectedBaseId = null;
  logs = [];
  refreshInspector();
  assignInitialOrders();
  updateMoraleAndVictory();
  document.getElementById("stage-tag").textContent = cfg.tag;
  document.getElementById("stage-name").textContent = `${cfg.name} (${world.archetypeLabel} #${world.seed})`;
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

document.getElementById("btn-regen").onclick = () => {
  const newSeed = Math.floor(10000 + Math.random() * 89999);
  if (saveData.stages[currentStageIdx]) {
    saveData.stages[currentStageIdx].seed = newSeed;
    persistSave();
  }
  loadStage(currentStageIdx, newSeed);
  showToast(`已生成全新戰場 #${newSeed}`);
};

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
    edges: world.edges.map(e => ({ from: e.from, to: e.to })),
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