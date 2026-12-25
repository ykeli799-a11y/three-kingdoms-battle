/**
 * Eastern Han (190 CE) waterway illustration layer.
 *
 * These are low-confidence corridor reconstructions for map context, not
 * surveyed channel centre-lines. They are deliberately separate from the
 * movement graph: rivers do not create roads, crossings, or movement rules.
 */
export const WORLD_WATERWAYS_190 = Object.freeze([
  Object.freeze({
    id: "yellow_river_eastern_han",
    name: "黃河",
    kind: "major",
    period: "東漢王景治河後河道（約70–220年）",
    confidence: "low",
    coordinateBasis: "依王景治河後東漢河道研究與濮陽—東阿一帶古河道研究，僅繪本戰區內的區域走廊；不是精確河槽測量線。",
    sourceIds: Object.freeze(["yellow_river_han_course_research", "yellow_river_puyang_donge_research"]),
    points: Object.freeze([
      Object.freeze({ lat: 34.91, lon: 112.42 }),
      Object.freeze({ lat: 35.00, lon: 112.76 }),
      Object.freeze({ lat: 35.12, lon: 113.12 }),
      Object.freeze({ lat: 35.24, lon: 113.53 }),
      Object.freeze({ lat: 35.39, lon: 113.94 }),
      Object.freeze({ lat: 35.56, lon: 114.30 }),
      Object.freeze({ lat: 35.83, lon: 114.58 }),
      Object.freeze({ lat: 35.91, lon: 115.08 }),
      Object.freeze({ lat: 36.02, lon: 115.62 }),
      Object.freeze({ lat: 36.15, lon: 116.18 }),
      Object.freeze({ lat: 36.28, lon: 116.75 })
    ])
  }),
  Object.freeze({
    id: "luo_river_han_basin",
    name: "洛水",
    kind: "tributary",
    period: "漢魏洛陽盆地水系",
    confidence: "low",
    coordinateBasis: "依漢魏時期洛陽盆地河流研究及現代地形走向繪製區域示意；漢代河槽與匯流點仍有變遷，不代表精確古河道。",
    sourceIds: Object.freeze(["luoyang_basin_river_course_research"]),
    points: Object.freeze([
      Object.freeze({ lat: 34.66, lon: 112.20 }),
      Object.freeze({ lat: 34.70, lon: 112.43 }),
      Object.freeze({ lat: 34.75, lon: 112.66 }),
      Object.freeze({ lat: 34.79, lon: 112.88 }),
      Object.freeze({ lat: 34.84, lon: 113.10 })
    ])
  }),
  Object.freeze({
    id: "yi_river_han_basin",
    name: "伊水",
    kind: "tributary",
    period: "漢魏洛陽盆地水系",
    confidence: "low",
    coordinateBasis: "依漢魏時期伊水流向研究與現代河谷地形繪製區域示意；不表示已復原東漢精確河槽或匯流位置。",
    sourceIds: Object.freeze(["luoyang_basin_river_course_research"]),
    points: Object.freeze([
      Object.freeze({ lat: 34.32, lon: 112.47 }),
      Object.freeze({ lat: 34.43, lon: 112.51 }),
      Object.freeze({ lat: 34.54, lon: 112.57 }),
      Object.freeze({ lat: 34.64, lon: 112.62 }),
      Object.freeze({ lat: 34.72, lon: 112.68 })
    ])
  })
]);
