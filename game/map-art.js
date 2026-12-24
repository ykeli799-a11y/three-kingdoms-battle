const NS = "http://www.w3.org/2000/svg";

function node(tag, attrs = {}) {
  const element = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, String(value)));
  return element;
}

/**
 * Decorative relief layer for the playable Central Plains map.
 * It deliberately adds no rivers, settlements, borders or routes:
 * those must come from verified geography data.
 */
export function drawMapArtwork(svg) {
  const defs = node("defs");
  const land = node("linearGradient", { id: "map-land", x1: "0", y1: "0", x2: "1", y2: "1" });
  land.append(node("stop", { offset: "0%", "stop-color": "#778064" }));
  land.append(node("stop", { offset: "52%", "stop-color": "#5e6c52" }));
  land.append(node("stop", { offset: "100%", "stop-color": "#414e42" }));
  defs.append(land);

  const grain = node("pattern", { id: "map-grain", width: "46", height: "46", patternUnits: "userSpaceOnUse" });
  grain.append(node("path", { d: "M4 8l7 -2m16 13l5 -1M8 36l8 2m20 -24l4 2", stroke: "#e2d3a3", "stroke-width": ".7", opacity: ".13", fill: "none" }));
  grain.append(node("circle", { cx: "27", cy: "33", r: ".8", fill: "#17241b", opacity: ".18" }));
  defs.append(grain);

  const glow = node("radialGradient", { id: "map-light", cx: "48%", cy: "44%", r: "68%" });
  glow.append(node("stop", { offset: "0%", "stop-color": "#b3a77b", "stop-opacity": ".22" }));
  glow.append(node("stop", { offset: "100%", "stop-color": "#111a16", "stop-opacity": ".28" }));
  defs.append(glow);
  svg.append(defs);

  const terrain = node("g", { class: "map-artwork", "aria-hidden": "true" });
  terrain.append(node("rect", { x: "0", y: "0", width: "1000", height: "500", fill: "url(#map-land)" }));
  terrain.append(node("rect", { x: "0", y: "0", width: "1000", height: "500", fill: "url(#map-grain)" }));
  terrain.append(node("rect", { x: "0", y: "0", width: "1000", height: "500", fill: "url(#map-light)" }));

  const contours = [
    "M-40 110 C90 48 164 72 236 35 S390 22 454 70 S610 116 690 72 S870 28 1040 88",
    "M-40 132 C86 78 160 96 242 58 S390 48 460 92 S610 139 700 95 S875 55 1040 110",
    "M-40 156 C78 106 170 122 250 84 S402 74 470 115 S620 160 708 120 S890 82 1040 137",
    "M-30 360 C85 310 150 330 218 288 S345 270 418 310 S560 370 650 330 S820 286 1030 350",
    "M-30 386 C88 340 158 356 228 316 S352 300 430 338 S568 395 660 356 S830 312 1030 376",
    "M-30 414 C90 370 166 384 238 346 S364 330 442 366 S580 424 672 384 S842 340 1030 405",
    "M140 -30 C178 48 168 102 208 160 S242 260 206 330 S188 420 238 540",
    "M170 -30 C208 46 196 108 238 166 S270 262 238 336 S220 426 270 540",
    "M820 -30 C778 42 800 112 760 170 S744 270 790 334 S810 430 770 540",
    "M850 -30 C808 44 830 116 790 176 S774 274 820 340 S840 432 800 540"
  ];
  contours.forEach((d, index) => {
    terrain.append(node("path", { d, class: "terrain-contour", opacity: index < 6 ? ".32" : ".2" }));
  });

  const relief = [
    "M0 0 C90 12 120 38 156 82 C184 116 178 148 138 176 C92 205 45 194 0 218 Z",
    "M0 500 L0 388 C52 350 112 350 156 380 C198 410 208 458 246 500 Z",
    "M1000 500 L1000 380 C948 350 908 366 876 402 C842 440 834 468 804 500 Z"
  ];
  relief.forEach((d) => terrain.append(node("path", { d, fill: "#293b31", opacity: ".18" })));

  const frame = node("rect", { x: "10", y: "10", width: "980", height: "480", rx: "2", class: "map-inner-frame" });
  terrain.append(frame);
  svg.prepend(terrain);
}
