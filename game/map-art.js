const NS = "http://www.w3.org/2000/svg";

function node(tag, attrs = {}) {
  const el = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, String(value)));
  return el;
}

function seeded(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function curve(points) {
  if (!points.length) return "";
  let d = "M" + points[0].x.toFixed(1) + " " + points[0].y.toFixed(1);
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i], b = points[i + 1];
    d += " Q" + a.x.toFixed(1) + " " + a.y.toFixed(1) + " " + ((a.x + b.x) / 2).toFixed(1) + " " + ((a.y + b.y) / 2).toFixed(1);
  }
  const last = points[points.length - 1];
  return d + " T" + last.x.toFixed(1) + " " + last.y.toFixed(1);
}

function ridge(group, random, x, y, width, height, peaks) {
  const points = [];
  for (let i = 0; i <= peaks * 2; i += 1) {
    points.push({
      x: x + width * i / (peaks * 2),
      y: y + (i % 2 ? -height * (0.58 + random() * 0.42) : height * (0.12 + random() * 0.16))
    });
  }
  const base = y + height * 0.55;
  const silhouette = curve(points) + " L" + (x + width) + " " + base + " L" + x + " " + base + " Z";
  group.append(node("path", { d: silhouette, fill: "#24352b", opacity: ".34" }));
  group.append(node("path", { d: curve(points), fill: "none", stroke: "#e0d3a8", "stroke-width": "2", opacity: ".22", "stroke-linecap": "round" }));
  points.forEach((p, i) => {
    if (i % 2 !== 1) return;
    const r = height * (0.13 + random() * 0.1);
    group.append(node("path", {
      d: "M" + (p.x-r) + " " + (p.y+r) + " Q" + (p.x-r*.3) + " " + (p.y-r*.25) + " " + p.x + " " + (p.y-r*.48) + " Q" + (p.x+r*.35) + " " + (p.y-r*.1) + " " + (p.x+r) + " " + (p.y+r),
      fill: "none", stroke: "#f0e4bd", "stroke-width": "1.4", opacity: ".2", "stroke-linecap": "round"
    }));
  });
}

function hill(group, random, cx, cy, size) {
  const points = [];
  for (let i = 0; i < 12; i += 1) {
    const angle = Math.PI * 2 * i / 12;
    const radius = size * (0.68 + random() * 0.42);
    points.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius * 0.52 });
  }
  const d = curve(points) + " Z";
  group.append(node("path", { d, fill: "#25372d", opacity: ".13" }));
  for (let ring = 1; ring <= 3; ring += 1) {
    const rx = size * (0.7 - ring * 0.13);
    group.append(node("ellipse", {
      cx, cy, rx, ry: rx * 0.48, fill: "none",
      stroke: ring === 1 ? "#d8cda2" : "#26372d",
      "stroke-width": "1", opacity: ring === 1 ? ".14" : ".1",
      transform: "rotate(-12 " + cx + " " + cy + ")"
    }));
  }
}

/**
 * Decorative procedural relief only. No rivers, named landforms, roads,
 * settlements, faction borders or armies are fabricated here.
 */
export function drawMapArtwork(svg) {
  const defs = node("defs");
  const land = node("linearGradient", { id: "map-land", x1: "0", y1: "0", x2: "1", y2: "1" });
  land.append(node("stop", { offset: "0%", "stop-color": "#918b6b" }));
  land.append(node("stop", { offset: "45%", "stop-color": "#788160" }));
  land.append(node("stop", { offset: "100%", "stop-color": "#4c5b47" }));
  defs.append(land);

  const grain = node("pattern", { id: "map-grain", width: "34", height: "34", patternUnits: "userSpaceOnUse" });
  grain.append(node("path", { d: "M2 7l8 -2m10 13l6 -2M5 29l7 1m15 -17l5 2", stroke: "#e5d8ad", "stroke-width": ".65", opacity: ".18", fill: "none" }));
  grain.append(node("circle", { cx: "18", cy: "29", r: ".8", fill: "#1b2a20", opacity: ".2" }));
  defs.append(grain);

  const light = node("radialGradient", { id: "map-light", cx: "48%", cy: "42%", r: "75%" });
  light.append(node("stop", { offset: "0%", "stop-color": "#d6c99a", "stop-opacity": ".2" }));
  light.append(node("stop", { offset: "100%", "stop-color": "#18241d", "stop-opacity": ".36" }));
  defs.append(light);
  svg.append(defs);

  const terrain = node("g", { class: "map-artwork", "aria-hidden": "true" });
  terrain.append(node("rect", { x: "0", y: "0", width: "1000", height: "500", fill: "url(#map-land)" }));

  const lowlands = node("g");
  [
    "M-30 190 C90 135 170 160 245 130 S390 115 470 155 S620 210 720 170 S900 120 1030 165",
    "M-25 225 C80 175 165 192 250 164 S405 150 485 190 S630 242 730 205 S910 160 1025 205",
    "M-20 275 C95 230 175 245 265 215 S415 202 500 242 S650 292 750 255 S920 210 1025 252",
    "M-25 320 C85 280 180 292 270 265 S420 250 510 288 S660 338 760 302 S920 262 1025 300"
  ].forEach((d, i) => lowlands.append(node("path", {
    d, fill: "none", stroke: i % 2 ? "#27382d" : "#d5c99b",
    "stroke-width": i % 2 ? "1.3" : "1.8", opacity: ".16"
  })));
  terrain.append(lowlands);

  const random = seeded(190190);
  const ridges = node("g");
  ridge(ridges, random, -35, 105, 500, 118, 8);
  ridge(ridges, random, 565, 82, 490, 132, 8);
  ridge(ridges, random, -25, 465, 470, 112, 7);
  ridge(ridges, random, 600, 455, 450, 120, 7);
  terrain.append(ridges);

  const hills = node("g");
  for (let i = 0; i < 26; i += 1) hill(hills, random, 35 + random() * 930, 35 + random() * 430, 18 + random() * 46);
  terrain.append(hills);

  const texture = node("g");
  for (let i = 0; i < 150; i += 1) {
    const x = random() * 1000, y = random() * 500;
    const length = 3 + random() * 13, bend = (random() - 0.5) * 5;
    texture.append(node("path", {
      d: "M" + x.toFixed(1) + " " + y.toFixed(1) + " q" + (length / 2).toFixed(1) + " " + bend.toFixed(1) + " " + length.toFixed(1) + " 0",
      fill: "none", stroke: random() > 0.5 ? "#e2d6ad" : "#26382d",
      "stroke-width": ".8", opacity: ".2"
    }));
  }
  terrain.append(texture);
  terrain.append(node("rect", { x: "0", y: "0", width: "1000", height: "500", fill: "url(#map-grain)" }));
  terrain.append(node("rect", { x: "0", y: "0", width: "1000", height: "500", fill: "url(#map-light)" }));
  terrain.append(node("rect", { x: "10", y: "10", width: "980", height: "480", rx: "2", class: "map-inner-frame" }));
  svg.prepend(terrain);
}
