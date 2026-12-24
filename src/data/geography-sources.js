/**
 * Source catalogue for the first Eastern Han Central Plains geography slice.
 * CHGIS records were consulted only as research leads and are not redistributed.
 */
export const GEOGRAPHY_SOURCES_V1 = Object.freeze([
  {
    sourceId: "hou_hanshu_junguo_zhi",
    title: "《後漢書·郡國志》",
    url: "https://www.shidianguji.com/zh/book/HY2998/chapter/1kvp7pinfntid",
    publisher: "識典古籍",
    sourceType: "primary_text",
    notes: "Eastern Han administrative gazetteer. Lists 河南尹、滎陽 and 陳留郡 counties; supports the existence and administrative context of the named places, not modern coordinates."
  },
  {
    sourceId: "luoyang_henan_gov",
    title: "河南省人民政府：東漢至北魏洛陽故城遺址",
    url: "https://english.henan.gov.cn/2023/01-09/2669530.html",
    publisher: "河南省人民政府",
    sourceType: "official_heritage_record",
    notes: "Identifies the Eastern Han to Northern Wei Luoyang city site and places it on the Yiluo Plain east of modern Luoyang."
  },
  {
    sourceId: "luoyang_site_coordinates",
    title: "漢魏洛陽故城座標與遺址資訊",
    url: "https://zh.wikipedia.org/wiki/%E6%B1%89%E9%AD%8F%E6%B4%9B%E9%98%B3%E6%95%85%E5%9F%8E",
    publisher: "維基百科（彙整公開遺址資訊）",
    sourceType: "coordinate_reference",
    notes: "Used only for an approximate representative point of the archaeological site; not a surveyed city-centre coordinate."
  },
  {
    sourceId: "hulao_xingyang_gov",
    title: "荥阳市人民政府：荥阳与虎牢关、成皋城遗址",
    url: "https://www.xingyang.gov.cn/bmdt/9869939.jhtml",
    publisher: "荥阳市人民政府",
    sourceType: "official_local_history",
    notes: "Describes Hulao Pass, its strategic position, historical names and the Chenggao city remains in the Hulao area."
  },
  {
    sourceId: "hulao_pass_coordinates",
    title: "Hulao Pass location reference",
    url: "https://en.wikipedia.org/wiki/Hulao_Pass",
    publisher: "Wikipedia",
    sourceType: "coordinate_reference",
    notes: "Used as an approximate map point for the pass area; the exact ancient gate and fortification footprint requires archaeological confirmation."
  },
  {
    sourceId: "chenliu_historical_geography",
    title: "《欽定古今圖書集成·職方典·陳留縣》",
    url: "https://zh.wikisource.org/zh-hans/%E6%AC%BD%E5%AE%9A%E5%8F%A4%E4%BB%8A%E5%9C%96%E6%9B%B8%E9%9B%86%E6%88%90/%E6%96%B9%E8%BC%BF%E5%BD%99%E7%B7%A8/%E8%81%B7%E6%96%B9%E5%85%B8/%E7%AC%AC0373%E5%8D%B7",
    publisher: "維基文庫",
    sourceType: "historical_geography_text",
    notes: "Records the Han-era Chenliu county seat as an older walled site north of the later county seat; exact modern identification is uncertain."
  },
  {
    sourceId: "chenliu_modern_reference",
    title: "GeoNames: Chenliu populated place",
    url: "https://www.geonames.org/1815102/chenliu.html",
    publisher: "GeoNames",
    sourceType: "modern_coordinate_reference",
    notes: "Provides the modern Chenliu town reference point. The ancient-city point in this data set is offset north using the historical gazetteer's approximate '20 li north' description and is explicitly low-confidence."
  },
  {
    sourceId: "chenliu_local_gov",
    title: "河南政務服務網：陳留鎮簡介",
    url: "https://www.hnzwfw.gov.cn/410212101000/detail.html?region=410212101000",
    publisher: "河南政務服務網",
    sourceType: "official_local_geography",
    notes: "Confirms the modern Chenliu town location relative to Kaifeng; it is not treated as the exact Han county seat."
  },
  {
    sourceId: "xu_county_history",
    title: "建安區人民政府：許縣歷史沿革",
    url: "https://www.jianan.gov.cn/jagk/002002/subpage.html",
    publisher: "許昌市建安區人民政府",
    sourceType: "official_local_history",
    notes: "States that Xu County was established in the Han period and that Cao Cao moved the Han court to Xu in 196 CE; supports the distinction between 許縣 and the later 許都."
  },
  {
    sourceId: "xu_site_archaeology",
    title: "許昌市人民政府：漢魏許都故城遺址考古勘探",
    url: "https://www.xuchang.gov.cn/zjxc/005010/20251205/49e3c6e9-df14-4442-a9d5-10c356cc2676.html",
    publisher: "許昌市人民政府",
    sourceType: "official_archaeology_record",
    notes: "Locates the Han-Wei Xudu archaeological site around Zhangpan Town and identifies it as the place to which the Han emperor was moved in the late Eastern Han."
  },
  {
    sourceId: "xu_site_coordinates",
    title: "Amap: 漢魏許都故城遺址",
    url: "https://www.amap.com/place/B017600REV",
    publisher: "高德地圖",
    sourceType: "coordinate_reference",
    notes: "Used as an approximate representative coordinate for the archaeological site, not as a claim that the modern Xuchang city centre was the Han county seat."
  }
]);
