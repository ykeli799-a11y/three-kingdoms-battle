import { GEOGRAPHY_SOURCES_V1 } from "./geography-sources.js";

const sourceById = new Map(GEOGRAPHY_SOURCES_V1.map((source) => [source.sourceId, source]));

function refs(...sourceIds) {
  return sourceIds.map((sourceId) => {
    const source = sourceById.get(sourceId);
    return {
      sourceId,
      title: source.title,
      url: source.url
    };
  });
}

/**
 * First continuous playable slice of the Eastern Han Central Plains.
 *
 * The 190 CE scenario uses historical city identities, not modern city-centre
 * coordinates. Route lengths are corridor estimates, explicitly marked as
 * geographic reconstruction rather than attested Han road mileage.
 *
 * The Chenliu ancient-seat coordinate is especially uncertain: a Qing
 * geographical source places the Han-era walled seat about 20 li north of the
 * later county seat. The point is an approximate reconstruction only.
 */
export const WORLD_GEOGRAPHY_190 = Object.freeze({
  schemaVersion: 1,
  coordinateSystem: "WGS84",
  scenarioYear: 190,
  regionId: "eastern_han_central_plains_west",
  regionName: "東漢中原戰略區：河內—雒陽—鄴—黎陽—濮陽—陳留—潁川—南陽—汝南",
  notes: [
    "此為第一塊連續可玩區域，不是完整東漢天下地圖。",
    "城市存在與行政背景優先參照《後漢書·郡國志》；座標以考古遺址或現代地理參照點作低精度定位。",
    "陳留漢代故城的精確位置尚有疑義，採低可信度推定點，不可視為已確認遺址座標。",
    "道路距離為沿地形走廊的遊戲用重建估算，不是史書記載里程，也不是兩點直線距離。",
    "本資料未複製或重新散布 CHGIS 資料。",
    "河內懷縣、汝南平輿、黎陽、濮陽與孟津／延津渡津均以區域代表點呈現；現代座標不代表東漢城牆、古渡登岸點或精確軍營位置。"
  ],
  nodes: [
    {
      id: "node_luoyang",
      cityId: "city_luoyang",
      name: "雒陽",
      type: "city",
      coordinates: { lat: 34.719483, lon: 112.618301 },
      evidenceType: "historical_attested",
      confidence: "high",
      validFromYear: 25,
      validToYear: 220,
      modernReference: "河南省洛陽市東部漢魏洛陽故城遺址",
      coordinateBasis: "漢魏洛陽故城考古遺址代表點；非現代洛陽市中心。",
      historicalNotes: "東漢都城。漢魏洛陽故城位於今洛陽市區以東約十五公里的伊洛平原。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "luoyang_henan_gov", "luoyang_site_coordinates")
    },
    {
      id: "pass_hulao",
      name: "虎牢關",
      type: "pass",
      coordinates: { lat: 34.847, lon: 113.199 },
      evidenceType: "historical_attested",
      confidence: "medium",
      validFromYear: -500,
      validToYear: 220,
      modernReference: "河南省滎陽市汜水鎮虎牢關一帶",
      coordinateBasis: "關隘區域代表點；不是已測定的東漢關門中心點。",
      historicalNotes: "扼守中原東西交通要道，與成皋故城遺址及汜水谷地相關。具體城關範圍仍需考古資料細化。",
      sourceRefs: refs("hulao_xingyang_gov", "hulao_pass_coordinates")
    },
    {
      id: "node_chenliu",
      cityId: "city_chenliu",
      name: "陳留",
      type: "city",
      coordinates: { lat: 34.76, lon: 114.528 },
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      validFromYear: -221,
      validToYear: 221,
      modernReference: "今河南省開封市祥符區陳留鎮以北約十公里的推定區域",
      coordinateBasis: "以現代陳留鎮 GeoNames 參照點為基準，依清代方志所載漢代陳留故城在後世縣治北約二十里推估；不是實測遺址座標。",
      historicalNotes: "東漢陳留郡治。故城具體位置與後世縣治有差異，需進一步考古確認；本點只供第一版路網測試及遊戲區域連接。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "chenliu_historical_geography", "chenliu_modern_reference", "chenliu_local_gov")
    },
    {
      id: "node_xu",
      cityId: "city_xu",
      name: "許縣",
      type: "city",
      coordinates: { lat: 33.989372, lon: 114.019262 },
      evidenceType: "historical_attested",
      confidence: "medium",
      validFromYear: -201,
      validToYear: 220,
      modernReference: "河南省許昌市建安區張潘鎮漢魏許都故城遺址",
      coordinateBasis: "漢魏許都故城考古遺址代表點；東漢建安元年（196）後稱許都，190 劇本仍以許縣名義顯示。",
      historicalNotes: "西漢初析置許縣；建安元年（196）曹操迎漢獻帝都許，故190年場景應稱許縣，不應提前稱許都。",
      sourceRefs: refs("xu_county_history", "xu_site_archaeology", "xu_site_coordinates")
    },
    {
      id: "node_zhongmu",
      cityId: "city_zhongmu",
      name: "中牟",
      type: "city",
      coordinates: { lat: 34.722710, lon: 114.033153 },
      evidenceType: "historical_attested",
      confidence: "medium",
      validFromYear: -300,
      validToYear: 220,
      modernReference: "河南省鄭州市中牟縣東關洞上村一帶",
      coordinateBasis: "使用現代東關村代表點定位縣城東關古城區域；2023年報導指出此處發現古城牆且上層夯土可追溯漢代，非古城牆精確測量點。",
      historicalNotes: "《後漢書·郡國志》列中牟於河南尹。古城具體範圍與城牆年代仍在研究，本節點以東關古城區域作中等可信度代表點。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "zhongmu_ancient_city", "zhongmu_dongguan_coordinates")
    },
    {
      id: "node_ye",
      cityId: "city_ye",
      name: "鄴",
      type: "city",
      coordinates: { lat: 36.2752, lon: 114.3892 },
      evidenceType: "historical_attested",
      confidence: "medium",
      validFromYear: -221,
      validToYear: 220,
      modernReference: "今河北省邯鄲市臨漳縣鄴城遺址一帶",
      coordinateBasis: "採用中研院地名規範資料庫鄴縣歷史地名代表點；用於戰略地圖定位，不代表190年城牆或營帳的精確測量點。",
      historicalNotes: "東漢鄴縣為冀州重要城邑。初平元年史料記載冀州牧韓馥留鄴；本劇本據此將鄴列為韓馥勢力的行政根據城，屬合理歷史推定。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "ye_county_dila")
    },
    {
      id: "crossing_guandu",
      name: "官渡",
      type: "river_crossing",
      coordinates: { lat: 34.745637, lon: 114.053797 },
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      validFromYear: -100,
      validToYear: 220,
      modernReference: "河南省鄭州市中牟縣官渡鎮官渡橋村一帶",
      coordinateBasis: "使用現代官渡橋村代表點定位官渡渡口/戰場走廊；非古河道或渡口的考古測量點。",
      historicalNotes: "官渡為交通渡口地名，建安五年（200）此地一帶發生官渡之戰。節點表示渡口與戰場區域，不表示戰場邊界或精確交戰位置。",
      battleYear: 200,
      sourceRefs: refs("guandu_battle_location", "guandu_bridge_coordinates")
    },
    {
      id: "node_yangzhai",
      cityId: "city_yangzhai",
      name: "陽翟",
      type: "city",
      coordinates: { lat: 34.142, lon: 113.489 },
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      validFromYear: -221,
      validToYear: 220,
      modernReference: "今河南省禹州市一帶",
      coordinateBasis: "東漢潁川郡治陽翟的歷史行政地位依DILA地名規範資料庫；地圖座標採現代禹州市代表點作低可信度區域定位，不直接使用DILA原始GRS67座標，也不代表東漢城牆精確位置。",
      historicalNotes: "陽翟為東漢潁川郡治。此處由歷史郡治參照升為可操作城池，但190年實際控制歸屬尚無足夠依據，開局保持中立。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "yingchuan_commandery_dila", "yangzhai_modern_reference")
    },
    {
      id: "node_wan",
      cityId: "city_wan",
      name: "宛",
      type: "city",
      coordinates: { lat: 33.01398, lon: 112.55283 },
      evidenceType: "historical_attested",
      confidence: "low",
      validFromYear: -206,
      validToYear: 220,
      modernReference: "今河南省南陽市宛城區漢宛城遺址一帶",
      coordinateBasis: "採漢宛城遺址公開代表點；2024年考古研究確認漢代宛城及南陽郡治位置在今宛城區，但古城邊界仍未完全確定。",
      historicalNotes: "宛為東漢南陽郡治，並是南陽盆地的重要城市。190年開局實際控制歸屬尚未在本劇本確認，故先列中立，不把袁術屯魯陽誤作宛城控制權。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "wan_city_archaeology_2024", "wan_city_site_coordinates")
    },

    {
      id: "node_huai",
      cityId: "city_huai",
      name: "懷縣",
      type: "city",
      coordinates: { lat: 35.10, lon: 113.34 },
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      validFromYear: -206,
      validToYear: 220,
      modernReference: "今河南省焦作市武陟縣西側懷縣故城區域",
      coordinateBasis: "《武陟縣志》記漢懷縣故城在後世武陟縣西十一里張村；以現代武陟縣代表點向西估算區域位置，僅供戰略地圖定位，非古城測量點。DILA河內郡條目原始座標為GRS67，未直接混用為本圖WGS84座標。",
      historicalNotes: "懷縣為東漢河內郡治。此節點代表懷縣故城區域，黃河與沁水歷代改道、古城遺址保存狀況均使精確位置仍有不確定性。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "henei_commandery_dila", "huai_county_site_wuzhi_annals", "wuzhi_modern_reference")
    },
    {
      id: "node_pingyu",
      cityId: "city_pingyu",
      name: "平輿",
      type: "city",
      coordinates: { lat: 32.9584, lon: 114.6303 },
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      validFromYear: -206,
      validToYear: 220,
      modernReference: "今河南省駐馬店市平輿縣一帶",
      coordinateBasis: "以現代平輿縣代表點作汝南地區低可信度區域定位。《讀史方輿紀要》記漢平輿為汝南郡治，但古城相對後世府城的位置與現代縣城是否重合尚未確定；此點不代表漢代城牆精確位置。",
      historicalNotes: "平輿為漢代汝南郡重要縣邑，並曾為郡治。190年控制權未有足夠證據，開局保持中立。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "pingyu_historical_seat", "pingyu_modern_reference")
    },
    {
      id: "crossing_mengjin",
      name: "孟津渡區域",
      type: "river_crossing",
      coordinates: { lat: 34.8158, lon: 112.6302 },
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      validFromYear: -500,
      validToYear: 220,
      modernReference: "今河南省洛陽市孟津區會盟鎮及黃河沿岸",
      coordinateBasis: "以會盟鎮現代代表點標示孟津渡區域；研究指出黃河南北岸有多處渡口，且古河道變遷使具體登岸點仍有爭議。",
      historicalNotes: "孟津渡與東漢小平津為不同渡口；本節點只代表孟津渡與孟津關相關的黃河交通區域，不把兩處渡口混為一處，也不指定精確關址。",
      sourceRefs: refs("mengjin_ferry_eight_passes", "mengjin_ferry_research", "huimeng_modern_reference")
    },

    {
      id: "node_liyang",
      cityId: "city_liyang",
      name: "黎陽",
      type: "city",
      coordinates: { lat: 35.67757, lon: 114.56793 },
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      validFromYear: -206,
      validToYear: 220,
      modernReference: "今河南省鶴壁市浚縣黎陽故城遺址一帶",
      coordinateBasis: "河南省文物考古研究院確認黎陽城遺址位於浚縣黎陽街道河道村東，並為西漢至北宋故城；座標採附近黎陽廣場現代代表點作低可信度定位，不等於遺址中心或東漢城牆位置。",
      historicalNotes: "黎陽縣屬東漢魏郡。此節點代表漢代黎陽縣城區域，河道變遷及後世城址沿革使精確漢代城垣仍需進一步考證。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "liyang_city_archaeology", "liyang_han_county_history", "liyang_modern_reference")
    },
    {
      id: "node_puyang",
      cityId: "city_puyang",
      name: "濮陽",
      type: "city",
      coordinates: { lat: 35.66361, lon: 115.08426 },
      evidenceType: "historical_attested",
      confidence: "low",
      validFromYear: -221,
      validToYear: 220,
      modernReference: "今河南省濮陽市濮陽縣五星鄉高城遺址一帶",
      coordinateBasis: "使用濮陽高城遺址公開代表座標；考古研究支持其與秦漢東郡郡治的歷史地理關係，但遺址範圍廣大且黃河淤積深厚，座標不代表東漢城門或完整城牆中心。",
      historicalNotes: "濮陽為東郡重要治所區域。190年當地具體控制者未在本劇本確認，開局保持中立，不推定為曹操或其他勢力所有。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "puyang_gaocheng_archaeology", "puyang_dongjun_historical_seat", "puyang_gaocheng_coordinates")
    },
    {
      id: "crossing_yanjin",
      name: "延津／靈昌津區域",
      type: "river_crossing",
      coordinates: { lat: 35.1658, lon: 114.2057 },
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      validFromYear: -200,
      validToYear: 220,
      modernReference: "今河南省新鄉市延津縣一帶",
      coordinateBasis: "《元和郡縣圖志》記延津即靈昌津；使用現代延津縣代表點作區域定位，古黃河河道與津渡位置均有變遷，非精確登岸點。",
      historicalNotes: "此節點代表東郡北部黃河渡津區域，不代表一座可治理城池，也不將現代延津縣治冒充漢代渡口精確位置。",
      sourceRefs: refs("yanjin_lingchang_ferry_history", "yanjin_modern_reference")
    },
  ],
  edges: [
    {
      id: "road_luoyang_hulao",
      from: "node_luoyang",
      to: "pass_hulao",
      distanceKm: 75,
      routeKind: "mountain_pass",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "沿伊洛平原東出、接近成皋/虎牢關隘的地形走廊估算；非史書里程。",
      historicalNotes: "洛陽向東通往成皋、虎牢的戰略走廊；具體漢代道路線位尚未確認。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "luoyang_henan_gov", "hulao_xingyang_gov")
    },
    {
      id: "road_hulao_chenliu",
      from: "pass_hulao",
      to: "node_chenliu",
      distanceKm: 150,
      routeKind: "major_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "由虎牢關東出中原平原、通往陳留郡治方向的走廊估算；非史書里程。",
      historicalNotes: "連接成皋關隘與陳留郡治方向。古道具體線位及渡河點仍待考證。",
      sourceRefs: refs("hulao_xingyang_gov", "hou_hanshu_junguo_zhi", "chenliu_historical_geography")
    },
    {
      id: "road_chenliu_xu",
      from: "node_chenliu",
      to: "node_xu",
      distanceKm: 125,
      routeKind: "regional_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "沿陳留南向許縣的平原交通走廊估算；非史書里程，尚無可確認的單一路線線位。",
      historicalNotes: "連接陳留郡與潁川郡許縣方向的遊戲路網重建；後續需以漢代水系、古城與考古資料細化。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "chenliu_historical_geography", "xu_county_history")
    },
    {
      id: "road_chenliu_zhongmu",
      from: "node_chenliu",
      to: "node_zhongmu",
      distanceKm: 65,
      routeKind: "major_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "依陳留與中牟古城區域位置及平原交通走廊估算；非史書里程。",
      historicalNotes: "連接陳留郡與河南尹中牟方向的重建路段，尚無可確認的東漢道路線位。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "chenliu_historical_geography", "zhongmu_ancient_city")
    },
    {
      id: "road_chenliu_ye",
      from: "node_chenliu",
      to: "node_ye",
      distanceKm: 220,
      routeKind: "major_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "依陳留與鄴的歷史地名代表點及華北平原南北交通方向估算；非史書里程，也非已確認的單一道路線位。",
      historicalNotes: "此連線只作本版戰略移動的低可信度路廊重建；東漢具體道路、渡河點與里程仍待考證。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "ye_county_dila")
    },
    {
      id: "road_zhongmu_guandu",
      from: "node_zhongmu",
      to: "crossing_guandu",
      distanceKm: 5,
      routeKind: "regional_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "兩個現代遺址區域代表點之間的短程走廊估算；非史書里程。",
      historicalNotes: "中牟古城區與官渡橋村渡口/戰場走廊之間的近距離連接。",
      sourceRefs: refs("zhongmu_ancient_city", "guandu_battle_location", "guandu_bridge_coordinates")
    },

    {
      id: "road_xu_yangzhai",
      from: "node_xu",
      to: "node_yangzhai",
      distanceKm: 75,
      routeKind: "regional_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "依許縣與陽翟歷史地名區域位置推估的潁川北部交通走廊；非史書里程，也非已確認的單一道路線位。",
      historicalNotes: "連接許縣與潁川郡治陽翟的低可信度戰略路廊；實際漢代道路與渡河點仍待考證。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "xu_county_history", "yingchuan_commandery_dila")
    },
    {
      id: "road_yangzhai_wan",
      from: "node_yangzhai",
      to: "node_wan",
      distanceKm: 185,
      routeKind: "regional_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "依陽翟與宛兩處歷史城市代表點及伏牛山東側、南陽盆地北緣的區域交通方向估算；非史書里程，非已確認古道線位。",
      historicalNotes: "此連線只代表潁川南部通往南陽盆地的低可信度戰略走廊；未經考古確認，不表示部隊可沿直線穿越山地。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "yingchuan_commandery_dila", "wan_city_archaeology_2024")
    },
    {
      id: "road_zhongmu_xu",
      from: "node_zhongmu",
      to: "node_xu",
      distanceKm: 115,
      routeKind: "regional_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "依中牟至許縣之間平原地形走廊估算；非史書里程。",
      historicalNotes: "連接河南尹中牟與潁川郡許縣方向的遊戲路網重建，古道與渡河位置仍待考證。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "zhongmu_ancient_city", "xu_county_history")
    },
    {
      id: "road_luoyang_mengjin",
      from: "node_luoyang",
      to: "crossing_mengjin",
      distanceKm: 25,
      routeKind: "regional_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "雒陽北向孟津渡區域的短程交通走廊估算；非史書里程，也不表示古道線位已確認。",
      historicalNotes: "連接東漢都城與黃河孟津渡區域；渡口位置會受古河道變遷影響。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "mengjin_ferry_eight_passes", "mengjin_ferry_research")
    },
    {
      id: "road_mengjin_huai",
      from: "crossing_mengjin",
      to: "node_huai",
      distanceKm: 95,
      routeKind: "river_crossing",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "由孟津渡區域跨黃河連接河內懷縣方向的戰略走廊估算；非史書里程，亦非精確渡船航線。",
      historicalNotes: "此路段代表洛陽與河內之間的黃河渡運通道；實際渡口與兩岸登岸點需依水文考古再細化。",
      sourceRefs: refs("henei_commandery_dila", "huai_county_site_wuzhi_annals", "mengjin_ferry_research")
    },
    {
      id: "road_huai_ye",
      from: "node_huai",
      to: "node_ye",
      distanceKm: 210,
      routeKind: "major_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "河內懷縣向東通往魏郡鄴縣的華北平原戰略走廊估算；非史書里程，也非已確認單一道路線位。",
      historicalNotes: "擴展河內與冀州南部的戰略連接；沿途渡口與縣邑仍待逐一考證。",
      sourceRefs: refs("henei_commandery_dila", "ye_county_dila", "hou_hanshu_junguo_zhi")
    },
    {
      id: "road_xu_pingyu",
      from: "node_xu",
      to: "node_pingyu",
      distanceKm: 165,
      routeKind: "regional_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "許縣南向汝南平輿地區的平原交通走廊估算；非史書里程，古道線位與河流渡點尚未確認。",
      historicalNotes: "連接潁川與汝南北部的低可信度戰略走廊，不能視為直線行軍路徑。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "xu_county_history", "pingyu_historical_seat")
    },
    {
      id: "road_wan_pingyu",
      from: "node_wan",
      to: "node_pingyu",
      distanceKm: 245,
      routeKind: "regional_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "南陽盆地東南向汝南地區的區域交通走廊估算；非史書里程，並未將淮河支流與古渡位置假設為已知。",
      historicalNotes: "連接宛與汝南的南部戰略路廊；沿線縣邑、水系和實際道路仍需分批考證。",
      sourceRefs: refs("wan_city_archaeology_2024", "pingyu_historical_seat", "hou_hanshu_junguo_zhi")
    },

    {
      id: "road_chenliu_yanjin",
      from: "node_chenliu",
      to: "crossing_yanjin",
      distanceKm: 75,
      routeKind: "regional_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "陳留向北通往延津／靈昌津區域的平原走廊估算；非史書里程，也非已確認古道線位。",
      historicalNotes: "此路段只表示陳留郡北向黃河渡津的戰略走廊，實際道路與古河道需進一步考證。",
      sourceRefs: refs("hou_hanshu_junguo_zhi", "yanjin_lingchang_ferry_history")
    },
    {
      id: "road_yanjin_liyang",
      from: "crossing_yanjin",
      to: "node_liyang",
      distanceKm: 90,
      routeKind: "river_crossing",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "由延津／靈昌津渡津區域向北連接黎陽的走廊估算；非史書里程，渡河線位不確定。",
      historicalNotes: "連接黃河南北交通與魏郡黎陽方向；古黃河河道曾多次改道，路線僅供戰略層使用。",
      sourceRefs: refs("yanjin_lingchang_ferry_history", "liyang_city_archaeology", "liyang_han_county_history")
    },
    {
      id: "road_ye_liyang",
      from: "node_ye",
      to: "node_liyang",
      distanceKm: 95,
      routeKind: "major_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "鄴向魏郡黎陽的南向平原交通走廊估算；非史書里程，具體道路與渡口仍待考證。",
      historicalNotes: "連接冀州南部鄴縣與黎陽縣城區域的低可信度路廊。",
      sourceRefs: refs("ye_county_dila", "liyang_city_archaeology", "liyang_han_county_history")
    },
    {
      id: "road_liyang_puyang",
      from: "node_liyang",
      to: "node_puyang",
      distanceKm: 70,
      routeKind: "regional_road",
      bidirectional: true,
      evidenceType: "geographic_reconstruction",
      confidence: "low",
      distanceBasis: "黎陽向東南連接濮陽的區域交通走廊估算；非史書里程，古黃河支流與渡點未作精確復原。",
      historicalNotes: "連接魏郡黎陽與東郡濮陽的低可信度戰略路廊，不表示可沿直線穿越古河道。",
      sourceRefs: refs("liyang_city_archaeology", "puyang_gaocheng_archaeology", "puyang_dongjun_historical_seat")
    },
  ]
});
