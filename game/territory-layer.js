const PALETTE = ["#a64f3e", "#526f83", "#8a7042", "#667a50", "#80618a", "#4c7774"];

export function factionColor(factionId) {
  if (!factionId) return "#8c8a7a";
  let hash = 0;
  for (let index = 0; index < factionId.length; index += 1) {
    hash = (hash * 31 + factionId.charCodeAt(index)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}

function clipHalfPlane(polygon, a, b, c) {
  if (!polygon.length) return [];
  const output = [];
  const inside = (point) => a * point.x + b * point.y <= c + 1e-7;
  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index];
    const next = polygon[(index + 1) % polygon.length];
    const currentInside = inside(current);
    const nextInside = inside(next);
    if (currentInside) output.push(current);
    if (currentInside !== nextInside) {
      const dx = next.x - current.x;
      const dy = next.y - current.y;
      const denominator = a * dx + b * dy;
      if (Math.abs(denominator) > 1e-9) {
        const ratio = (c - a * current.x - b * current.y) / denominator;
        output.push({ x: current.x + ratio * dx, y: current.y + ratio * dy });
      }
    }
  }
  return output;
}

function makeInfluenceShape(center, radius, seed) {
  const points = [];
  const phase = [...seed].reduce((value, character) => value + character.charCodeAt(0), 0);
  const count = 40;
  for (let index = 0; index < count; index += 1) {
    const angle = (Math.PI * 2 * index) / count;
    const roughness = 0.88 + 0.055 * Math.sin(angle * 3 + phase) + 0.035 * Math.cos(angle * 5 - phase * 0.7);
    const distance = radius * roughness;
    points.push({
      x: center.x + Math.cos(angle) * distance,
      y: center.y + Math.sin(angle) * distance
    });
  }
  return points;
}

/**
 * Build gameplay influence regions around owned cities.
 * These are deliberately approximate visual aids, not historical borders.
 * Each city's region is clipped to its nearest owned-city site so regions never overlap.
 */
export function buildTerritoryCells(nodes, cities, project, radius = 165) {
  const nodeByCityId = new Map(nodes.filter((node) => node.cityId).map((node) => [node.cityId, node]));
  const sites = cities
    .filter((city) => city.ownerFactionId && nodeByCityId.has(city.id))
    .map((city) => ({ city, point: project(nodeByCityId.get(city.id)) }))
    .filter((site) => Number.isFinite(site.point.x) && Number.isFinite(site.point.y));

  return sites.map((site) => {
    let polygon = makeInfluenceShape(site.point, radius, site.city.id);
    for (const other of sites) {
      if (other === site) continue;
      const a = 2 * (other.point.x - site.point.x);
      const b = 2 * (other.point.y - site.point.y);
      const c = other.point.x ** 2 + other.point.y ** 2 - site.point.x ** 2 - site.point.y ** 2;
      polygon = clipHalfPlane(polygon, a, b, c);
    }
    polygon = clipHalfPlane(polygon, -1, 0, -35);
    polygon = clipHalfPlane(polygon, 1, 0, 965);
    polygon = clipHalfPlane(polygon, 0, -1, -35);
    polygon = clipHalfPlane(polygon, 0, 1, 465);
    return {
      cityId: site.city.id,
      factionId: site.city.ownerFactionId,
      color: factionColor(site.city.ownerFactionId),
      points: polygon
    };
  }).filter((cell) => cell.points.length >= 3);
}
